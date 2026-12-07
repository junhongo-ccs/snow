import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer/three';
import type { SnowSurface } from './snow-surface';

// Snow on the buildings: every face that looks up (roofs, eaves, ledges) whitens as the snow
// deepens, as the ground does, by the same measure (the snow surface's snowCover). Without it the
// ground lay white under bare roofs, and the town didn't read as snowed in (seen on the Quest,
// 2026-12-07).
//
// Color only, in the buildings' own shaders: no geometry is added, so it costs next to nothing.
// The snow has no thickness on the roofs yet.
//
// A face's upness is its normal's height in the scene (y is up), taken in the fragment shader
// after the normal is known, flat-shaded or not: `normal` there is in view space, and multiplying
// by the view matrix from the left turns it back into the scene's frame.

// Upness (normal.y) from which a face starts to take snow, and by which it is fully white. A
// level roof is 1; a 35° pitched roof 0.82; a wall 0.
const UP_FROM = 0.5;
const UP_FULL = 0.8;

export function addRoofSnow( { buildings, snow }: { buildings: TilesRenderer, snow: SnowSurface } ) {

	const done = new WeakSet<THREE.Material>();

	function addSnow( material: THREE.Material ) {

		if ( done.has( material ) ) return; // the plain buildings share one material
		done.add( material );
		const previous = material.onBeforeCompile;
		material.onBeforeCompile = ( shader, renderer ) => {

			previous.call( material, shader, renderer );
			shader.uniforms.snowCover = snow.uniforms.snowCover;
			shader.uniforms.snowColor = snow.uniforms.snowColor;
			shader.fragmentShader = shader.fragmentShader
				.replace( '#include <common>', '#include <common>\nuniform float snowCover;\nuniform vec3 snowColor;' )
				// After the normal is known and before the lights use diffuseColor.
				.replace( '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
					float snowUp = ( vec4( normal, 0.0 ) * viewMatrix ).y;
					diffuseColor.rgb = mix( diffuseColor.rgb, snowColor, smoothstep( ${ UP_FROM.toFixed( 2 ) }, ${ UP_FULL.toFixed( 2 ) }, snowUp ) * snowCover );` );

		};
		material.customProgramCacheKey = () => 'roof-snow';
		material.needsUpdate = true;

	}

	// After M01's own load-model listener, which sets the buildings' materials (it was added
	// first, and listeners run in order).
	buildings.addEventListener( 'load-model', ( { scene: model }: { scene: THREE.Object3D } ) => model.traverse( obj => {

		const mesh = obj as THREE.Mesh;
		if ( mesh.isMesh ) addSnow( mesh.material as THREE.Material );

	} ) );

}
