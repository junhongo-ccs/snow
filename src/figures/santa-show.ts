import * as THREE from 'three';

// What happens when Santa is pressed, besides the words (santa-greeting.ts): he hops on his seat,
// the bubble swells out of his head, and small gold stars burst around him (the user, 2026-12-15:
// "星でいいね", chosen in Storybook over snow puffing up as he lands, and over colored paper).
//
// The model has no bones, so the hop is the whole of him lifted, squashed and stretched about his
// seat. The stars are one set of points, moved by the GPU from each one's first speed and the time.
// The view is never moved: that would make people sick in VR.

// The hop, s from the press.
const CROUCH = 0.12; // down until here
export const LAND = 0.5; // in the air until here
const SETTLE = 0.5; // then this long springing back
const HOP = 0.5; // m up at the top
// The bubble swelling.
const SWELL_FROM = 0.2, SWELL_TO = 0.5;

const STARS = 44;
export const BURST = 0.3; // s from the press: about the top of the hop
const CHEST = 0.8; // m over his seat, where they burst from
const COLORS = [ '#ffc21a', '#f5a800', '#ffd75e' ];
const DRAG = 2.6; // 1/s: how soon the burst is spent
const FALL = 0.9; // m/s, what they come down at in the end
// The stars are drawn at their own size, and fly as far as they do, from REF m; nearer they grow,
// and farther they shrink, only by the square root, so that they show from 30 m, the farthest he is
// pressed from, and don't fill the view from 2 m (降参).
const REF = 10;

// How he is: lifted (m), and his height and width against his own, about his seat.
export type SantaPose = { lift: number, tall: number, wide: number };

const between = ( a: number, b: number ) => a + Math.random() * ( b - a );

export function createSantaShow( { scene }: { scene: THREE.Scene } ) {

	const geometry = new THREE.BufferGeometry();
	const attribute = ( name: string, size: number ) => {

		const a = new THREE.BufferAttribute( new Float32Array( STARS * size ), size );
		geometry.setAttribute( name, a );
		return a;

	};
	// m/s at the start, in his frame: x along the edge, z out over the street. As "position", which
	// three.js counts the points by.
	const speed = attribute( 'position', 3 );
	const look = attribute( 'aLook', 3 ); // how long it lasts (s), size (m), phase
	const color = attribute( 'aColor', 3 );

	const uniforms = {
		uTime: { value: 0 }, // s since the burst
		uSpread: { value: 1 },
		uViewportHalfHeight: { value: 500 },
	};
	// Depth written as the renderer's logarithmic depth buffer wants it (as snowfall-effect.ts).
	const material = new THREE.ShaderMaterial( {
		uniforms,
		transparent: true,
		depthWrite: false,
		vertexShader: /* glsl */`
			#include <common>
			#include <logdepthbuf_pars_vertex>
			attribute vec3 aLook;
			attribute vec3 aColor;
			uniform float uTime;
			uniform float uSpread;
			uniform float uViewportHalfHeight;
			varying vec3 vColor;
			varying float vAlpha;
			varying float vTurn;
			void main() {
				float u = uTime / aLook.x;
				// Slowed by the air: the push dies away, and it falls at an even speed in the end.
				float pushed = ( 1.0 - exp( - ${ DRAG.toFixed( 2 ) } * uTime ) ) / ${ DRAG.toFixed( 2 ) };
				vec3 p = vec3( 0.0, ${ CHEST.toFixed( 2 ) }, 0.0 ) + position * uSpread * pushed;
				p.y -= ${ FALL.toFixed( 2 ) } * ( uTime - pushed );
				// They sway as they come down.
				float phase = aLook.z * 6.2832;
				p.xz += 0.12 * vec2( sin( uTime * 3.0 + phase ) - sin( phase ), cos( uTime * 2.3 + phase ) - cos( phase ) );
				vColor = aColor;
				vTurn = phase + uTime * ( aLook.z > 0.5 ? 2.5 : -2.5 );
				vAlpha = 1.0 - smoothstep( 0.65, 1.0, u );
				vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
				gl_Position = projectionMatrix * mvPosition;
				gl_PointSize = clamp( aLook.y * uSpread * projectionMatrix[ 1 ][ 1 ] * uViewportHalfHeight / - mvPosition.z, 2.0, 64.0 );
				#include <logdepthbuf_vertex>
			}
		`,
		fragmentShader: /* glsl */`
			#include <common>
			#include <logdepthbuf_pars_fragment>
			varying vec3 vColor;
			varying float vAlpha;
			varying float vTurn;
			void main() {
				#include <logdepthbuf_fragment>
				vec2 q = ( gl_PointCoord - 0.5 ) * 2.0;
				float c = cos( vTurn ), s = sin( vTurn );
				q = mat2( c, s, - s, c ) * q;
				// Five points: how far out the star's edge is, this way round.
				const float FIFTH = 6.2832 / 5.0;
				const float NOTCH = 0.45; // the notches, against the points
				float a = abs( mod( atan( q.x, q.y ) + 0.5 * FIFTH, FIFTH ) - 0.5 * FIFTH );
				float d = length( q ) - NOTCH * sin( 0.5 * FIFTH ) / ( NOTCH * sin( 0.5 * FIFTH - a ) + sin( a ) );
				float alpha = ( 1.0 - smoothstep( -0.1, 0.0, d ) ) * vAlpha;
				if ( alpha < 0.01 ) discard;
				// A darker rim, to show against the snow.
				gl_FragColor = vec4( vColor * mix( 1.0, 0.72, smoothstep( -0.25, -0.05, d ) ), alpha );
				#include <colorspace_fragment>
			}
		`,
	} );
	const stars = new THREE.Points( geometry, material );
	stars.name = 'santa-stars';
	stars.frustumCulled = false; // moved in the shader
	stars.renderOrder = 49; // under the bubble (50), so the words stay readable
	stars.visible = false;
	scene.add( stars );

	let t = Infinity; // s since the press
	let ends = 0; // s from the burst: the last star gone
	let still = false; // only the bubble, without a swell
	const tint = new THREE.Color();

	// From the start, whether or not the last one is over. `seat`: where he sits, on the snow;
	// `reduced`: the device asks for less motion.
	function play( { seat, facing, reduced }: { seat: THREE.Vector3, facing: THREE.Vector3, reduced: boolean } ) {

		t = 0;
		ends = 0;
		still = reduced;
		stars.position.copy( seat );
		stars.rotation.y = Math.atan2( facing.x, facing.z );
		for ( let i = 0; i < STARS; i ++ ) {

			// All around him, more up than down; far enough to show past the bubble.
			const round = ( i + Math.random() ) / STARS * 2 * Math.PI, out = between( 3.5, 7 ), lasts = between( 2, 2.5 );
			speed.setXYZ( i, Math.cos( round ) * out, Math.sin( round ) * out * 0.8 + 3, between( - 0.5, 1.8 ) );
			look.setXYZ( i, lasts, between( 0.16, 0.3 ), Math.random() );
			tint.set( COLORS[ i % COLORS.length ] );
			color.setXYZ( i, tint.r, tint.g, tint.b );
			ends = Math.max( ends, lasts );

		}

		for ( const a of [ speed, look, color ] ) a.needsUpdate = true;

	}

	function stop() {

		t = Infinity;

	}

	// Once a frame, with the eye and the drawn viewport's height (px).
	function update( dt: number, eye: THREE.Vector3, viewportHeight: number ) {

		t += dt;
		stars.visible = ! still && t > BURST && t < BURST + ends;
		if ( ! stars.visible ) return;
		uniforms.uTime.value = t - BURST;
		uniforms.uSpread.value = Math.sqrt( eye.distanceTo( stars.position ) / REF );
		uniforms.uViewportHalfHeight.value = viewportHeight / 2;

	}

	function pose(): SantaPose {

		let lift = 0, tall = 1;
		if ( still ) return { lift, tall, wide: 1 };
		if ( t < CROUCH ) tall = 1 - 0.2 * Math.sin( t / CROUCH * Math.PI / 2 );
		else if ( t < LAND ) {

			const u = ( t - CROUCH ) / ( LAND - CROUCH );
			lift = HOP * 4 * u * ( 1 - u );
			// From the crouch to a stretch at once, to his own height at the top, stretched coming down.
			tall = u < 0.15 ? THREE.MathUtils.lerp( 0.8, 1.098, u / 0.15 ) : 1 + 0.14 * Math.abs( 2 * u - 1 );

		} else if ( t < LAND + SETTLE ) {

			// Squashed as he lands, and springing back, less each time.
			const u = ( t - LAND ) / SETTLE;
			tall = 1 - 0.22 * Math.sin( u * 3 * Math.PI ) * ( 1 - u ) ** 2 + 0.14 * Math.max( 0, 1 - u * 12 );

		}

		return { lift, tall, wide: 1 / Math.sqrt( tall ) }; // as much of him as before

	}

	// The bubble's size against its full one: out of his head, a little too big, and back.
	function bubbleSize() {

		if ( still ) return 1;
		const u = THREE.MathUtils.clamp( ( t - SWELL_FROM ) / ( SWELL_TO - SWELL_FROM ), 0, 1 ) - 1;
		return 1 + 2.7 * u ** 3 + 1.7 * u ** 2;

	}

	return { play, stop, update, pose, bubbleSize };

}
