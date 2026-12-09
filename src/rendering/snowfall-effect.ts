import * as THREE from 'three';
import type { SnowfallIntensity } from '../domain/snow/scenario-store';

// M05 SnowfallEffect: falling snow, and the haze it makes (spec F04). Independent of the depth on
// the ground: snow can lie 300 cm deep under a clear sky, or fall on bare streets.
//
// The flakes fill a box around the eye (BOX) and are placed by the GPU from each one's seed and the
// time: falling, drifting with the wind, swaying. A flake that leaves the box comes back in on the
// other side, so wherever the user goes (walking, flying, in VR) it is snowing all around, with a
// fixed number of flakes. They fade out near the box's sides, so none pops in or out in view.
// The intensity sets how many are drawn (one buffer, a draw range) and how thick the haze is.
//
// The haze is the scene's fog, thickest at street level and thinning with height, so the town
// stays in sight from above.

const MAX_FLAKES = 24000;
const FLAKES: Record<SnowfallIntensity, number> = { off: 0, low: 4000, medium: 12000, high: MAX_FLAKES };
// FogExp2 densities at street level (per m). At 0.007, things 150 m off are about 2/3 hidden.
const HAZE: Record<SnowfallIntensity, number> = { off: 0, low: 0.002, medium: 0.004, high: 0.007 };
// Wind (m/s, toward east and south) by intensity: a heavier fall comes with more wind.
const WIND: Record<SnowfallIntensity, [ number, number ]> = { off: [ 0, 0 ], low: [ 0.3, 0.2 ], medium: [ 0.8, 0.5 ], high: [ 2.0, 1.2 ] };
// m, around the eye. At 80 × 40 × 80 the moderate fall (12k flakes) looked sparse, one flake to
// 21 m³; at this size it is one to 6 m³.
const BOX = new THREE.Vector3( 50, 30, 50 );
const FALL_SPEED = 1.0; // m/s, about a real snowflake's
const FLAKE_SIZE = 0.06; // m across
const HAZE_HEIGHT = 30; // m above the ground: the haze thins above this, in proportion
const HAZE_COLOR = new THREE.Color( '#dfe5ea' );
// The largest a flake is drawn (px). Near flakes are big and see-through, and many overlap in
// front of the eye: on the Quest 3, drawn twice (an eye each) at high resolution, that much
// painting dropped frames at the heavy fall (stutter, and black at the edges of view when the
// head turned, from the headset filling in the late frame). So VR caps them smaller.
const MAX_POINT = 32;
const MAX_POINT_VR = 8;

export function createSnowfall( { scene, groundHeightAt }: {
	scene: THREE.Scene,
	groundHeightAt: ( x: number, z: number ) => number | null,
} ) {

	// Each flake's seed: a place in the box (0..1 each way) and a phase for its sway and speed.
	const seeds = new Float32Array( MAX_FLAKES * 3 );
	const phases = new Float32Array( MAX_FLAKES );
	for ( let i = 0; i < MAX_FLAKES; i ++ ) {

		seeds[ 3 * i ] = Math.random();
		seeds[ 3 * i + 1 ] = Math.random();
		seeds[ 3 * i + 2 ] = Math.random();
		phases[ i ] = Math.random();

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( seeds, 3 ) );
	geometry.setAttribute( 'aPhase', new THREE.BufferAttribute( phases, 1 ) );
	geometry.setDrawRange( 0, 0 );

	const uniforms = {
		uTime: { value: 0 },
		uEye: { value: new THREE.Vector3() },
		uBox: { value: BOX },
		uFall: { value: FALL_SPEED },
		uWind: { value: new THREE.Vector2() },
		uSize: { value: FLAKE_SIZE },
		uViewportHalfHeight: { value: 500 },
		uMaxPoint: { value: MAX_POINT },
	};

	// The renderer uses a logarithmic depth buffer: a custom shader must write depth the same way,
	// or the flakes would sort wrongly against the buildings.
	const material = new THREE.ShaderMaterial( {
		uniforms,
		transparent: true,
		depthWrite: false,
		vertexShader: /* glsl */`
			#include <common>
			#include <logdepthbuf_pars_vertex>
			attribute float aPhase;
			uniform float uTime;
			uniform vec3 uEye;
			uniform vec3 uBox;
			uniform float uFall;
			uniform vec2 uWind;
			uniform float uSize;
			uniform float uViewportHalfHeight;
			uniform float uMaxPoint;
			varying float vAlpha;
			void main() {
				float swirl = aPhase * 6.2832;
				vec3 p = position * uBox;
				p.y -= uTime * uFall * ( 0.7 + 0.6 * aPhase );
				p.xz += uWind * uTime + vec2( sin( uTime * 1.3 + swirl ), cos( uTime * 0.9 + swirl ) ) * 0.4;
				// Wrapped into the box around the eye.
				vec3 offset = mod( p - uEye + 0.5 * uBox, uBox ) - 0.5 * uBox;
				vec3 edge = abs( offset ) / uBox;
				vAlpha = 1.0 - smoothstep( 0.35, 0.5, max( max( edge.x, edge.y ), edge.z ) );
				vec4 mvPosition = viewMatrix * vec4( uEye + offset, 1.0 );
				gl_Position = projectionMatrix * mvPosition;
				// The flake's size on screen; at least a pixel and a half, so distant ones still show,
				// and at most uMaxPoint px, so a flake brushing the eye doesn't fill a large part of the
				// view (see MAX_POINT_VR).
				gl_PointSize = clamp( uSize * projectionMatrix[ 1 ][ 1 ] * uViewportHalfHeight / -mvPosition.z, 1.5, uMaxPoint );
				#include <logdepthbuf_vertex>
			}
		`,
		fragmentShader: /* glsl */`
			#include <common>
			#include <logdepthbuf_pars_fragment>
			varying float vAlpha;
			void main() {
				#include <logdepthbuf_fragment>
				float d = length( gl_PointCoord - 0.5 );
				float alpha = ( 1.0 - smoothstep( 0.2, 0.5, d ) ) * vAlpha * 0.9;
				if ( alpha < 0.01 ) discard;
				gl_FragColor = vec4( vec3( 1.0 ), alpha );
			}
		`,
	} );

	const flakes = new THREE.Points( geometry, material );
	flakes.name = 'snowfall';
	flakes.frustumCulled = false; // placed in the shader around the eye
	flakes.renderOrder = 50; // after the opaque town and the snow
	flakes.visible = false;
	scene.add( flakes );

	const sky = ( scene.background as THREE.Color ).clone();
	const fog = new THREE.FogExp2( HAZE_COLOR, 0 );
	let intensity: SnowfallIntensity = 'off';

	function setIntensity( next: SnowfallIntensity ) {

		intensity = next;
		geometry.setDrawRange( 0, FLAKES[ next ] );
		flakes.visible = FLAKES[ next ] > 0;
		uniforms.uWind.value.set( ...WIND[ next ] );
		// The sky whitens with the fall, toward the haze's color.
		( scene.background as THREE.Color ).copy( sky ).lerp( HAZE_COLOR, next === 'off' ? 0 : next === 'low' ? 0.4 : next === 'medium' ? 0.7 : 1 );
		scene.fog = next === 'off' ? null : fog;

	}

	// Once a frame, with the eye's position in the scene, the drawn viewport's height (px) and
	// whether it is drawn in a headset.
	function update( dt: number, eye: THREE.Vector3, viewportHeight: number, inVR: boolean ) {

		if ( intensity === 'off' ) return;
		uniforms.uTime.value += dt;
		uniforms.uEye.value.copy( eye );
		uniforms.uViewportHalfHeight.value = viewportHeight / 2;
		uniforms.uMaxPoint.value = inVR ? MAX_POINT_VR : MAX_POINT;
		const ground = groundHeightAt( eye.x, eye.z ) ?? 0;
		fog.density = HAZE[ intensity ] / Math.max( 1, ( eye.y - ground ) / HAZE_HEIGHT );

	}

	return { setIntensity, update, get intensity() { return intensity; } };

}

export type Snowfall = ReturnType<typeof createSnowfall>;
