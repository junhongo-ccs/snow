import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer/three';
import type { ClearanceMask } from './clearance-mask';

// M03 SnowSurfaceModel: an even layer of snow, `depth` meters above the ground everywhere
// (spec F02: relative to the ground, not a level surface). Two ways to draw it, to compare at
// Gate G2:
//
//   'lift'  (案A) the terrain itself is raised by the depth and turned white.
//   'layer' (案B) a white layer over the terrain, sharing each terrain tile's geometry and
//           elevation texture, raised by the depth. The ground beneath stays as it was.
//           Gate G2 chose this one (docs/g2-snow-surface.md): the snow's material is its own
//           (M04), and clearing (M06) can cut the layer and show the street below.
//
// The terrain tiles are flat meshes lifted on the GPU by their elevation texture
// (three.js's displacementMap, along the vertex normal = straight up). The snow adds its depth
// in the same place in the vertex shader, from one shared uniform: changing the depth rebuilds
// no mesh (F02). The depth moves toward its target at RATE, so the snow rises and falls smoothly
// rather than jumping (and, with M10, so does a user standing on it).
//
// Buildings stand on the ground as solid boxes, so where the snow passes inside them their walls
// hide it. Roofs take their snow in roof-snow.ts.
//
// The virtual clearance (M06, clearance-mask.ts): with a mask set, the layer leaves out what lies
// over it, per pixel (the terrain's mesh is meters coarse, a road isn't). 'layer' only: 'lift' has
// no layer to cut, and ignores it.

export type SnowMethod = 'lift' | 'layer';

export type SnowSurface = {
	method: SnowMethod,
	setTargetDepthMeters( depth: number ): void, // where it goes; the depth itself follows smoothly
	jumpToDepthMeters( depth: number ): void, // at once, for comparing captures at fixed depths
	targetDepthMeters(): number,
	currentDepthMeters(): number, // the snow's height now (M10 stands the user on it)
	update( dt: number ): void, // call after the tiles' update, just before rendering
	setClearanceMask( mask: ClearanceMask | null ): void, // the cleared roads, or none (M06)
	// Not drawn at all, whatever the depth (the 重さを調べる switch: how heavy the snow is to draw).
	// The depth goes on as before, and the feet still stand on it.
	setHidden( on: boolean ): void,
	hidden(): boolean,
	// The snow's depth now in meters, how white it makes what it covers (0..1, full by
	// COVER_DEPTH) and its color, for other surfaces that take snow (roof-snow.ts). Shared
	// uniforms: read, don't write.
	uniforms: { snowLift: { value: number }, snowCover: { value: number }, snowColor: { value: THREE.Color } },
};

export const MAX_DEPTH = 3; // m (spec F02: 0–300 cm)
const RATE = 1.5; // m/s: 0 → 300 cm in 2 s
const COVER_DEPTH = 0.2; // m: 'lift' whitens the ground fully by this depth
export const MIN_VISIBLE = 0.01; // m: below this, 'layer' hides the layer (it would fight the ground)
// Under the scene's lights (hemisphere 2.2 + sun 1.6) a near-white Lambert surface goes past 1
// and clips to flat white everywhere, slopes and edges lost. This base lights to about 0.9 on
// level ground in the sun. The real look is M04's.
export const SNOW_COLOR = new THREE.Color( '#c8d0da' );

export function createSnowSurface( { terrain, method, scene }: {
	terrain: TilesRenderer,
	method: SnowMethod,
	scene: THREE.Scene, // where the layers go ('layer')
} ): SnowSurface {

	// One set of uniforms, shared by every terrain tile's (or snow layer's) material.
	const uniforms = {
		snowLift: { value: 0 }, // m above the ground
		snowCover: { value: 0 }, // 0..1, how white the lifted ground is ('lift')
		snowColor: { value: SNOW_COLOR },
	};
	// The clearance (M06), for the layers only: on or off, the mask, and scene ( x, z ) → its uv.
	const clearance = {
		clearOn: { value: 0 },
		clearMap: { value: new THREE.DataTexture( new Uint8Array( 1 ), 1, 1, THREE.RedFormat ) as THREE.Texture },
		clearUv: { value: new THREE.Matrix3() },
	};
	let target = 0;
	let current = 0;
	let hidden = false;
	// 'layer': each loaded terrain tile's mesh and its snow layer. The layers aren't the tiles'
	// children: the terrain plugin's raycast walks every mesh in a tile, and would do its work twice
	// (measured 1.5–2× the time). They sit in the scene and follow their tile each frame instead.
	const layers = new Map<THREE.Mesh, THREE.Mesh>();

	// Adds the snow to a material's shaders, after whatever it already does there (the terrain
	// material has its own onBeforeCompile, for the bump map).
	function addSnow( material: THREE.Material, cover: boolean ) {

		const previous = material.onBeforeCompile;
		material.onBeforeCompile = ( shader, renderer ) => {

			previous.call( material, shader, renderer );
			Object.assign( shader.uniforms, uniforms );
			shader.vertexShader = shader.vertexShader
				.replace( '#include <common>', '#include <common>\nuniform float snowLift;' )
				.replace( '#include <displacementmap_vertex>', '#include <displacementmap_vertex>\ntransformed += normalize( objectNormal ) * snowLift;' );
			if ( ! cover ) {

				// The layer: left out over the cleared roads, where the scene point's ( x, z ) falls
				// on the mask (M06).
				Object.assign( shader.uniforms, clearance );
				shader.vertexShader = shader.vertexShader
					.replace( '#include <common>', '#include <common>\nvarying vec2 vSnowXZ;' )
					.replace( '#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSnowXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;' );
				shader.fragmentShader = shader.fragmentShader
					.replace( '#include <common>', '#include <common>\nvarying vec2 vSnowXZ;\nuniform float clearOn;\nuniform sampler2D clearMap;\nuniform mat3 clearUv;' )
					.replace( '#include <clipping_planes_fragment>', [
						'#include <clipping_planes_fragment>',
						'if ( clearOn > 0.5 ) {',
						'	vec2 clearAt = ( clearUv * vec3( vSnowXZ, 1.0 ) ).xy;',
						'	if ( clearAt == clamp( clearAt, 0.0, 1.0 ) && texture2D( clearMap, clearAt ).r >= 0.5 ) discard;',
						'}',
					].join( '\n' ) );

			}

			if ( cover ) {

				shader.fragmentShader = shader.fragmentShader
					.replace( '#include <common>', '#include <common>\nuniform float snowCover;\nuniform vec3 snowColor;' )
					.replace( '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, snowColor, snowCover );' );

			}

		};
		material.customProgramCacheKey = () => `snow-${ cover ? 'cover' : 'lift' }`;
		material.needsUpdate = true;

	}

	// Runs on each terrain tile as it loads, with its material ready.
	const plugin = {
		name: 'SNOW_SURFACE_PLUGIN',
		processTileModel( tile: THREE.Object3D ) {

			const grounds: THREE.Mesh[] = [];
			tile.traverse( obj => {

				const mesh = obj as THREE.Mesh;
				if ( mesh.isMesh && ( mesh.material as THREE.MeshLambertMaterial ).displacementMap ) grounds.push( mesh );

			} );

			for ( const ground of grounds ) {

				if ( method === 'lift' ) {

					addSnow( ground.material as THREE.Material, true );
					continue;

				}

				// The terrain's material, cloned (keeping its bump shading and elevation texture),
				// in snow's color without the map.
				const material = ( ground.material as THREE.MeshLambertMaterial ).clone();
				material.map = null;
				material.color.copy( SNOW_COLOR );
				addSnow( material, false );
				const layer = new THREE.Mesh( ground.geometry, material );
				layer.name = 'snow-layer';
				layer.matrixAutoUpdate = false;
				// The geometry's bounds are the flat tile's, before the elevation lifts it; the tile
				// renderer has already culled the tiles out of view.
				layer.frustumCulled = false;
				layer.visible = false;
				scene.add( layer );
				layers.set( ground, layer );

			}

		},
	};
	terrain.registerPlugin( plugin );
	terrain.addEventListener( 'dispose-model', ( { scene: tile }: { scene: THREE.Object3D } ) => tile.traverse( obj => {

		const layer = layers.get( obj as THREE.Mesh );
		if ( ! layer ) return;
		scene.remove( layer );
		( layer.material as THREE.Material ).dispose(); // the geometry and textures are the tile's
		layers.delete( obj as THREE.Mesh );

	} ) );

	// Whether an object is drawn: it and its parents up to the scene are visible, and each is in
	// its parent's children. The tile renderer shows a tile by putting it in its group's children
	// and hides it by taking it out, but leaves the tile's `parent` pointing at the group: going by
	// `parent` alone counted 55 of 93 loaded tiles as shown when 7 were (2026-12-07).
	function shown( obj: THREE.Object3D ) {

		for ( let o: THREE.Object3D | null = obj; o; o = o.parent ) {

			if ( ! o.visible ) return false;
			if ( ( o as THREE.Scene ).isScene ) return true;
			if ( o.parent && ! o.parent.children.includes( o ) ) return false;

		}

		return false;

	}

	function apply() {

		uniforms.snowLift.value = hidden ? 0 : current;
		uniforms.snowCover.value = hidden ? 0 : Math.min( current / COVER_DEPTH, 1 );

	}

	// Each layer where its tile is, shown when its tile is and there is snow.
	function followTiles() {

		const deep = current >= MIN_VISIBLE && ! hidden;
		for ( const [ ground, layer ] of layers ) {

			layer.visible = deep && shown( ground );
			if ( ! layer.visible ) continue;
			ground.updateWorldMatrix( true, false );
			layer.matrix.copy( ground.matrixWorld );
			layer.matrixWorldNeedsUpdate = true;

		}

	}

	const clampDepth = ( d: number ) => THREE.MathUtils.clamp( d, 0, MAX_DEPTH );

	return {
		method,
		uniforms,
		setTargetDepthMeters( depth ) {

			target = clampDepth( depth );

		},
		jumpToDepthMeters( depth ) {

			target = current = clampDepth( depth );
			apply();

		},
		setHidden( on ) {

			hidden = on;
			apply();

		},
		hidden: () => hidden,
		targetDepthMeters: () => target,
		currentDepthMeters: () => current,
		setClearanceMask( mask ) {

			clearance.clearOn.value = mask && method === 'layer' ? 1 : 0;
			if ( ! mask ) return;
			clearance.clearMap.value = mask.texture;
			clearance.clearUv.value.copy( mask.uvFromScene );

		},
		update( dt ) {

			if ( current !== target ) {

				const step = RATE * dt;
				current = THREE.MathUtils.clamp( target, current - step, current + step );
				apply();

			}

			followTiles();

		},
	};

}
