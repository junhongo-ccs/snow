import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import type { Coordinates } from './coordinates';
import type { Site } from './site';
import { createTerrain, maskTo, type BaseMapKey } from './terrain';
import { TextureDownscalePlugin } from './texture-downscale-plugin';

// M01 CityDataAdapter: the site's ground (GSI 1 m DEM with a map over it) and its PLATEAU
// buildings, bridges and street furniture, placed in the scene's frame, loaded only within the
// site's area. It knows nothing
// of snow; the snow modules read the ground from it (groundHeightAt) and draw over it.

export type View = { camera: THREE.Camera, width: number, height: number };
export type CacheBudget = 'desktop' | 'headset';
export type LoadStatus = {
	progress: number, // 0..1 over every tileset
	settled: boolean, // nothing waiting, downloading or parsing
	failed: number, // tiles that failed to load
	refused: number, // tiles refused for want of memory (the cache is full)
	memoryMB: number, // in the shared tile cache
	errors: string[], // whole tilesets that failed, for the screen
};

// All tilesets share the library's LRU cache. A full cache refuses new tiles, which then stay
// missing (on the Quest, "loading" never ends), so keep it as large as the device allows.
// From naisui-3d (main.ts): desktop 0.75–1 GB, a headset 0.4–0.6 GB.
const CACHE: Record<CacheBudget, { min: number, max: number }> = {
	desktop: { min: 0.75 * 2 ** 30, max: 1 * 2 ** 30 },
	headset: { min: 0.4 * 2 ** 30, max: 0.6 * 2 ** 30 },
};

// How fine to load, as the screen error in pixels a tile may show before its children replace
// it (smaller is finer and heavier). naisui-3d's values: the ground 12, the buildings 8.
const GROUND_DETAIL = 12;
const BUILDING_DETAIL = 8;

// PLATEAU b3dm tiles are Draco-compressed glTF with CESIUM_RTC centers.
const dracoLoader = new DRACOLoader().setDecoderPath( 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/' );

// Raycasting the buildings (the roof under the user's feet, M10) tests every triangle without an
// index: 8–13 ms a ray over the ~290k triangles in view (2026-12-07). Each building mesh gets a
// bounding volume hierarchy as it loads, as naisui-3d does for its flood meshes.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

// /plateau's look in naisui-3d: one gray, faces flat so roofs and walls read by the light alone.
const plainBuilding = new THREE.MeshLambertMaterial( { color: '#b4b9c4', flatShading: true } );

export function createCityData( { site, coords, baseMap, plainBuildings, textureSize }: {
	site: Site,
	coords: Coordinates,
	baseMap: BaseMapKey,
	plainBuildings: boolean,
	textureSize: number, // px: the textured buildings' largest texture side (texture-downscale-plugin.ts)
} ) {

	const errors: string[] = [];

	function watchRootFailure( tiles: TilesRenderer, what: string ) {

		tiles.addEventListener( 'load-error', ( e: { tile: unknown, error?: Error } ) => {

			if ( e.tile === null ) errors.push( `${ what }を読み込めませんでした（${ e.error?.message ?? '原因不明' }）` );

		} );

	}

	const { tiles: terrain, elevationAt } = createTerrain( site.geoidHeight, baseMap, coords.loadArea() );
	terrain.errorTarget = GROUND_DETAIL;
	watchRootFailure( terrain, '地形' );

	// A PLATEAU structure tileset (buildings, bridges): within the area, its textures shrunk, its
	// meshes indexed for raycasts, drawn matte or in plain gray.
	function structures( url: string, what: string, plain: boolean, maxTexture: number ) {

		const tiles = new TilesRenderer( url );
		tiles.registerPlugin( new GLTFExtensionsPlugin( { rtc: true, dracoLoader } ) );
		if ( ! plain ) tiles.registerPlugin( new TextureDownscalePlugin( { maxSize: maxTexture } ) );
		maskTo( tiles, coords.loadArea() );
		tiles.errorTarget = BUILDING_DETAIL;
		watchRootFailure( tiles, what );
		tiles.addEventListener( 'load-model', ( { scene: model }: { scene: THREE.Object3D } ) => model.traverse( obj => {

			const mesh = obj as THREE.Mesh;
			if ( ! mesh.isMesh ) return;
			mesh.geometry.computeBoundsTree();
			if ( plain ) {

				mesh.material = plainBuilding;
				return;

			}

			// PLATEAU 渋谷区 2025's textured buildings come half metal (metalness 0.5, roughness 0.3).
			// A metal shows what it reflects, and with no environment map here it reflects nothing:
			// the walls drew at about half their brightness, near black (seen on the Quest,
			// 2026-12-07). Walls and decks are matte stone, concrete and glass seen in daylight.
			const material = mesh.material as THREE.MeshStandardMaterial;
			if ( material.isMeshStandardMaterial ) {

				material.metalness = 0;
				material.roughness = 1;

			}

		} ) );
		return tiles;

	}

	const buildings = structures( plainBuildings ? site.buildings.plain : site.buildings.textured, '建物', plainBuildings, textureSize );
	// The bridges' tiles are a few hundred triangles each but carry a texture apiece: at 1024 px,
	// 42 tiles held 241 MB (2026-12-07). They are gray concrete; 256 px keeps them to about 15 MB.
	const BRIDGE_TEXTURE = 256;
	const bridges = structures( site.bridges, '橋梁', plainBuildings, Math.min( textureSize, BRIDGE_TEXTURE ) );
	// Street furniture: 91 small tiles, each with its own texture (about 500 MB at 1024 px).
	const furniture = structures( site.furniture, '都市設備', plainBuildings, Math.min( textureSize, BRIDGE_TEXTURE ) );
	// Drawn only near the eye: thin poles and signs farther off can't be made out, and each furniture
	// tile is a draw call or two of its own. With all of them drawn they took 179 of a frame's 312
	// draw calls at the crossing (2026-12-07), and the Quest draws each eye apart.
	const FURNITURE_RANGE = 150; // m
	const furnitureSpheres = new WeakMap<THREE.Object3D, THREE.Sphere>();
	const sphereBox = new THREE.Box3();
	const eye = new THREE.Vector3();
	function cullFurniture( from: THREE.Vector3 ) {

		for ( const tile of furniture.group.children ) {

			let sphere = furnitureSpheres.get( tile );
			if ( ! sphere ) {

				tile.updateMatrixWorld( true );
				sphere = sphereBox.setFromObject( tile ).getBoundingSphere( new THREE.Sphere() );
				furnitureSpheres.set( tile, sphere );

			}

			tile.visible = sphere.distanceToPoint( from ) < FURNITURE_RANGE;

		}

	}

	const all = [ terrain, buildings, bridges, furniture ];
	for ( const t of all ) coords.world.add( t.group );

	function setCacheBudget( budget: CacheBudget ) {

		for ( const t of all ) {

			t.lruCache.minBytesSize = CACHE[ budget ].min;
			t.lruCache.maxBytesSize = CACHE[ budget ].max;

		}

	}

	setCacheBudget( 'desktop' );

	// Load for these views this frame: the camera on screen, the headset in VR, or also the VR
	// start point ahead of entering. Each view's resolution sets how fine the tiles load.
	function update( views: View[] ) {

		for ( const t of all ) {

			if ( t.cameras.length !== views.length || ! views.every( v => t.hasCamera( v.camera ) ) ) {

				t.cameras.slice().forEach( c => t.deleteCamera( c ) );
				views.forEach( v => t.setCamera( v.camera ) );

			}

			for ( const v of views ) t.setResolution( v.camera, v.width, v.height );
			t.update();

		}

		if ( views.length ) cullFurniture( eye.setFromMatrixPosition( views[ 0 ].camera.matrixWorld ) );

	}

	function status(): LoadStatus {

		const stats = all.map( statsOf );
		return {
			// Tiles loaded against tiles loaded or on their way, over every tileset. The renderer's own
			// loadProgress counts only what has been asked for so far, and read near 1 within seconds
			// of opening, when only the first, coarse tiles were in (2026-12-07).
			progress: ( () => {

				const loaded = stats.reduce( ( n, s ) => n + s.loaded, 0 );
				const coming = stats.reduce( ( n, s ) => n + s.queued + s.downloading + s.parsing, 0 );
				return loaded + coming === 0 ? 0 : loaded / ( loaded + coming );

			} )(),
			settled: stats.every( s => s.queued + s.downloading + s.parsing === 0 ) && all.every( t => t.root !== null || errors.length > 0 ),
			failed: stats.reduce( ( n, s ) => n + s.failed, 0 ),
			refused: stats.reduce( ( n, s ) => n + s.refused, 0 ),
			// One cache for all tilesets, so any of them reports the whole.
			memoryMB: Math.round( ( terrain.lruCache as unknown as { cachedBytes: number } ).cachedBytes / 1e6 ),
			errors,
		};

	}

	// Height of the ground (not roofs) under a point, in scene meters, or null where the terrain
	// isn't loaded. Read from the loaded elevation data (well under a millisecond). Where none is
	// loaded yet, raycast the terrain: its meshes are flat and lifted on the GPU, and only the
	// plugin's raycast, reached through the group, applies the elevation (4–8 ms a ray).
	const down = new THREE.Raycaster( new THREE.Vector3(), new THREE.Vector3( 0, - 1, 0 ) );
	down.firstHitOnly = true;
	const point = new THREE.Vector3();
	function groundHeightAt( x: number, z: number ): number | null {

		const { lat, lon } = coords.toLatLon( point.set( x, 0, z ) );
		const elevation = elevationAt( lat, lon );
		if ( elevation !== null ) return coords.toLocal( lat, lon, elevation ).y;
		down.ray.origin.set( x, 5000, z );
		return down.intersectObject( terrain.group, true )[ 0 ]?.point.y ?? null;

	}

	// What is in view of some tilesets, through their meshes: the groups' own raycast walks every
	// cached tile.
	function inView( sets: TilesRenderer[] ) {

		return sets.flatMap( t => ( t.group.visible ? t.group.children : [] ) );

	}

	// Height of the first roof or deck below `fromY` at (x, z), or null. Not the street furniture:
	// walking past a guardrail or a bollard shouldn't step the user up onto it.
	function roofBelow( x: number, fromY: number, z: number ): number | null {

		down.ray.origin.set( x, fromY, z );
		return down.intersectObjects( inView( [ buildings, bridges ] ), true )[ 0 ]?.point.y ?? null;

	}

	// Where a ray (a click) first meets the ground or a building, or null. For a click now and then:
	// the terrain's raycast takes a few ms.
	function groundAtRay( ray: THREE.Raycaster ): THREE.Vector3 | null {

		const targets = [ terrain.group, ...inView( [ buildings, bridges, furniture ] ) ];
		return ray.intersectObjects( targets, true )[ 0 ]?.point.clone() ?? null;

	}

	function setBuildingsVisible( on: boolean ) {

		buildings.group.visible = on;

	}

	function dispose() {

		for ( const t of all ) {

			coords.world.remove( t.group );
			t.dispose();

		}

	}

	return { terrain, buildings, bridges, furniture, update, status, setCacheBudget, groundHeightAt, roofBelow, groundAtRay, setBuildingsVisible, dispose };

}

export type CityData = ReturnType<typeof createCityData>;

// Counters the renderer keeps (not in its type declarations).
function statsOf( tiles: TilesRenderer ) {

	return ( tiles as unknown as { stats: Record<'loaded' | 'queued' | 'downloading' | 'parsing' | 'failed' | 'refused', number> } ).stats;

}
