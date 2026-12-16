import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { PriorityQueue } from '3d-tiles-renderer/core';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import type { Coordinates } from './coordinates';
import type { Site } from './site';
import { createTerrain, maskTo, type BaseMapKey } from './terrain';
import { TextureDownscalePlugin } from './texture-downscale-plugin';

// M01 CityDataAdapter: the site's ground (GSI 1 m DEM with a map over it) and its PLATEAU
// buildings and bridges, placed in the scene's frame, loaded only within the site's area. It knows nothing
// of snow; the snow modules read the ground from it (groundHeightAt) and draw over it.

export type View = { camera: THREE.Camera, width: number, height: number };
export type CacheBudget = 'desktop' | 'headset' | 'phone';
export type LoadStatus = {
	progress: number, // 0..1 over every tileset
	settled: boolean, // nothing waiting, downloading or parsing, and no failed tile left to retry
	failed: number, // tiles that failed to load
	refused: number, // tiles refused for want of memory (the cache is full)
	missing: string[], // what has holes for good (failed past the retries, or refused): 建物, 地形…
	memoryMB: number, // in the shared tile cache
	errors: string[], // whole tilesets that failed, for the screen
};

// A tile that fails to load (a timeout, the server's error) counts as done for the library: its
// coarser parent stops drawing for it, and it is never asked for again, so that spot stays empty.
// "読み込み完了" showed over buildings missing here and there on a PC (the user, 2026-12-11).
// Ask for the failed tiles again, a few times, some seconds apart.
const RETRY_AFTER = 5000; // ms after a failure is seen
const RETRIES = 3; // in a row, before leaving the holes
// The library's loading states (its constants.js; not in its type declarations).
const FAILED = - 1, UNLOADED = 0;

// All tilesets share the library's LRU cache. A full cache refuses new tiles, which then stay
// missing (on the Quest, "loading" never ends), so keep it as large as the device allows.
// From naisui-3d (main.ts): desktop 0.75–1 GB, a headset 0.4–0.6 GB, a phone 200–280 MB (iPhone's
// Safari closed naisui-3d's page at 430 MB, and after the second time said "問題が繰り返し起きました").
const CACHE: Record<CacheBudget, { min: number, max: number }> = {
	desktop: { min: 0.75 * 2 ** 30, max: 1 * 2 ** 30 },
	headset: { min: 0.4 * 2 ** 30, max: 0.6 * 2 ** 30 },
	phone: { min: 200e6, max: 280e6 },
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

export function createCityData( { site, coords, baseMap, plainBuildings, textureSize, structuresAtOnce, lightTown = false, halfFloatGround = false }: {
	site: Site,
	coords: Coordinates,
	baseMap: BaseMapKey,
	plainBuildings: boolean,
	textureSize: number, // px: the textured buildings' largest texture side (texture-downscale-plugin.ts)
	lightTown?: boolean, // the light tiles (site.lightTown), the whole area loaded at once and kept
	halfFloatGround?: boolean, // for a GPU that can't blend 32-bit floats (terrain.ts)
	structuresAtOnce?: number, // building and bridge tiles opened at a time (the library's own if left out)
} ) {

	const errors: string[] = [];

	function watchRootFailure( tiles: TilesRenderer, what: string ) {

		tiles.addEventListener( 'load-error', ( e: { tile: unknown, error?: Error } ) => {

			if ( e.tile === null ) errors.push( `${ what }を読み込めませんでした（${ e.error?.message ?? '原因不明' }）` );

		} );

	}

	const { tiles: terrain, elevationAt } = createTerrain( site.geoidHeight, baseMap, coords.loadArea(), lightTown, halfFloatGround );
	terrain.errorTarget = GROUND_DETAIL;
	watchRootFailure( terrain, '地形' );

	// A PLATEAU structure tileset (buildings, bridges): within the area, its textures shrunk, its
	// meshes indexed for raycasts, drawn matte or in plain gray.
	function structures( url: string, what: string, plain: boolean, maxTexture: number ) {

		const tiles = new TilesRenderer( url );
		tiles.registerPlugin( new GLTFExtensionsPlugin( { rtc: true, dracoLoader } ) );
		if ( ! plain ) tiles.registerPlugin( new TextureDownscalePlugin( { maxSize: maxTexture } ) );
		maskTo( tiles, coords.loadArea(), lightTown );
		// All of the town is there all the time: three.js leaves out what is out of view.
		if ( lightTown ) tiles.autoDisableRendererCulling = false;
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

	const buildings = structures( lightTown ? site.lightTown.buildings : plainBuildings ? site.buildings.plain : site.buildings.textured, '建物', plainBuildings, textureSize );
	// The bridges' tiles are a few hundred triangles each but carry a texture apiece: at 1024 px,
	// 42 tiles held 241 MB (2026-12-07). They are gray concrete; 256 px keeps them to about 15 MB.
	const BRIDGE_TEXTURE = 256;
	const bridges = structures( lightTown ? site.lightTown.bridges : site.bridges, '橋梁', plainBuildings, Math.min( textureSize, BRIDGE_TEXTURE ) );
	// (PLATEAU 渋谷区's street furniture, LOD3, lies only along Meiji-dori, 150–200 m east of the
	// crossing, nothing at the crossing or west of it: left out. Signals placed from
	// OpenStreetMap were tried and taken out too: a generic shape, standing in the road, facing the
	// wrong way, looked stuck on (2026-12-07).)

	// A building tile's image is up to 4096 px, 67 MB once decoded, before it is shrunk. The library
	// opens 5 tiles at a time: five such at once, 336 MB, stood over the tiles' own memory for a
	// moment (a PC with the phone's settings), and an iPhone closed the page while loading, "問題が
	// 繰り返し起きました" (2026-12-16). So the buildings and bridges get a queue of their own, with
	// fewer at a time; the terrain, whose images are small, keeps the library's.
	if ( structuresAtOnce ) {

		const queue = new PriorityQueue();
		queue.maxJobs = structuresAtOnce;
		queue.priorityCallback = buildings.parseQueue.priorityCallback;
		buildings.parseQueue = bridges.parseQueue = queue;

	}

	const all = [ terrain, buildings, bridges ];
	const names = new Map<TilesRenderer, string>( [ [ terrain, '地形' ], [ buildings, '建物' ], [ bridges, '橋梁' ] ] );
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

		retryFailed( performance.now() );
		for ( const t of all ) {

			if ( t.cameras.length !== views.length || ! views.every( v => t.hasCamera( v.camera ) ) ) {

				t.cameras.slice().forEach( c => t.deleteCamera( c ) );
				views.forEach( v => t.setCamera( v.camera ) );

			}

			for ( const v of views ) t.setResolution( v.camera, v.width, v.height );
			t.update();

		}

	}

	// The failed tiles asked for again (resetFailedTiles), RETRY_AFTER after they are seen, up to
	// RETRIES times in a row. The count starts over once all is in without a failure, or when more
	// tiles fail after it gave up (the view moved on to new ones).
	let retries = 0;
	let failingSince: number | null = null;
	let failedAtGiveUp: number | null = null; // the failed count once the last retry had come back
	const failedNow = () => all.reduce( ( n, t ) => n + statsOf( t ).failed, 0 );
	const idle = () => all.every( t => loadingOf( t ) === 0 );
	const givenUp = () => retries >= RETRIES && failedNow() > 0;

	function retryFailed( now: number ) {

		const failed = failedNow();
		if ( failed === 0 ) {

			failingSince = null;
			if ( idle() ) {

				retries = 0;
				failedAtGiveUp = null;

			}

			return;

		}

		if ( retries >= RETRIES ) {

			// The last retry's tiles fail one by one as they come back: count them all first.
			if ( failedAtGiveUp === null ) {

				if ( idle() ) failedAtGiveUp = failed;
				return;

			}

			if ( failed <= failedAtGiveUp ) return;
			retries = 0;
			failedAtGiveUp = null;

		}

		failingSince ??= now;
		if ( now - failingSince < RETRY_AFTER ) return;
		failingSince = null;
		retries ++;
		for ( const t of all ) if ( statsOf( t ).failed > 0 ) resetFailed( t );

	}

	// The library's resetFailedTiles does not do in 0.5.4 (2026-12-11), on two counts:
	// - it walks into children not yet prepared, which have no `internal`, and throws (in the frame
	//   loop here);
	// - it only marks a failed tile unloaded, and the tile stays in the cache, so asking for it
	//   again is turned away (LRUCache.add: already in) without a word: the tile is never loaded,
	//   and its parent no longer stands in for it either. "読み込み完了" showed over an empty town.
	// So each failed tile is taken out of the cache, which also marks it unloaded. A root that
	// failed is left alone: its message is on the screen.
	function resetFailed( tiles: TilesRenderer ) {

		type Tile = { internal?: { loadingState: number } };
		const walk = tiles as unknown as { traverse( before: ( tile: Tile ) => boolean, after: null, prepare: boolean ): void };
		const failed: Tile[] = [];
		walk.traverse( tile => {

			if ( tile.internal && tile.internal.loadingState === FAILED ) failed.push( tile );
			return false;

		}, null, false );
		for ( const tile of failed ) {

			if ( ! tiles.lruCache.remove( tile ) ) tile.internal!.loadingState = UNLOADED;

		}

		const stats = statsOf( tiles );
		stats.failed = Math.max( 0, stats.failed - failed.length );

	}

	function status(): LoadStatus {

		const stats = all.map( statsOf );
		const gaveUp = givenUp();
		return {
			// Tiles loaded against tiles loaded or on their way, over every tileset. The renderer's own
			// loadProgress counts only what has been asked for so far, and read near 1 within seconds
			// of opening, when only the first, coarse tiles were in (2026-12-07). Refused tiles, and
			// failed ones still to be retried, count as on their way: left out, the share jumped to 1
			// with them missing.
			progress: ( () => {

				const loaded = stats.reduce( ( n, s ) => n + s.loaded, 0 );
				const coming = stats.reduce( ( n, s ) => n + s.queued + s.downloading + s.parsing + s.refused + ( gaveUp ? 0 : s.failed ), 0 );
				return loaded + coming === 0 ? 0 : loaded / ( loaded + coming );

			} )(),
			settled: idle() && all.every( t => t.root !== null || errors.length > 0 ) && ( failedNow() === 0 || gaveUp ),
			failed: stats.reduce( ( n, s ) => n + s.failed, 0 ),
			refused: stats.reduce( ( n, s ) => n + s.refused, 0 ),
			missing: all.filter( t => statsOf( t ).refused > 0 || ( gaveUp && statsOf( t ).failed > 0 ) ).map( t => names.get( t )! ),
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

		return loadedGroundHeightAt( x, z ) ?? raycastGround( x, z );

	}

	// The same from the loaded elevation data only, never a raycast: null where none is loaded.
	// For many points at once (the clearance's snow walls).
	function loadedGroundHeightAt( x: number, z: number ): number | null {

		const { lat, lon } = coords.toLatLon( point.set( x, 0, z ) );
		const elevation = elevationAt( lat, lon );
		return elevation === null ? null : coords.toLocal( lat, lon, elevation ).y;

	}

	function raycastGround( x: number, z: number ): number | null {

		down.ray.origin.set( x, 5000, z );
		return down.intersectObject( terrain.group, true )[ 0 ]?.point.y ?? null;

	}

	// What is in view of some tilesets, through their meshes: the groups' own raycast walks every
	// cached tile.
	function inView( sets: TilesRenderer[] ) {

		return sets.flatMap( t => ( t.group.visible ? t.group.children : [] ) );

	}

	// Height of the first roof or deck below `fromY` at (x, z), or null.
	function roofBelow( x: number, fromY: number, z: number ): number | null {

		return roofAmong( inView( [ buildings, bridges ] ), x, fromY, z );

	}

	function roofAmong( tiles: THREE.Object3D[], x: number, fromY: number, z: number ): number | null {

		down.ray.origin.set( x, fromY, z );
		return down.intersectObjects( tiles, true )[ 0 ]?.point.y ?? null;

	}

	// The same over the tiles in view now, whatever comes into view or leaves it later: for a search
	// that takes some frames (santa.ts).
	function roofsInViewNow(): ( x: number, fromY: number, z: number ) => number | null {

		const tiles = inView( [ buildings, bridges ] );
		return ( x, fromY, z ) => roofAmong( tiles, x, fromY, z );

	}

	// The buildings' and bridges' meshes the town is made of now, at the detail shown, those out of
	// view too: the walls around someone walking (walls.ts), who may be walking backward.
	function structureMeshes(): THREE.Mesh[] {

		type Active = { activeTiles: Set<{ engineData?: { scene?: THREE.Object3D } }> };
		const meshes: THREE.Mesh[] = [];
		for ( const t of [ buildings, bridges ] ) {

			for ( const tile of ( t as unknown as Active ).activeTiles ) {

				tile.engineData?.scene?.traverse( obj => {

					if ( ( obj as THREE.Mesh ).isMesh ) meshes.push( obj as THREE.Mesh );

				} );

			}

		}

		return meshes;

	}

	// Where a ray (a click) first meets the ground or a building, or null. For a click now and then:
	// the terrain's raycast takes a few ms.
	function groundAtRay( ray: THREE.Raycaster ): THREE.Vector3 | null {

		const targets = [ terrain.group, ...inView( [ buildings, bridges ] ) ];
		return ray.intersectObjects( targets, true )[ 0 ]?.point.clone() ?? null;

	}

	function dispose() {

		for ( const t of all ) {

			coords.world.remove( t.group );
			t.dispose();

		}

	}

	return { terrain, buildings, bridges, update, status, setCacheBudget, groundHeightAt, loadedGroundHeightAt, roofBelow, roofsInViewNow, structureMeshes, groundAtRay, dispose };

}

export type CityData = ReturnType<typeof createCityData>;

// Counters the renderer keeps (not in its type declarations).
function statsOf( tiles: TilesRenderer ) {

	return ( tiles as unknown as { stats: Record<'loaded' | 'queued' | 'downloading' | 'parsing' | 'failed' | 'refused', number> } ).stats;

}

// Tiles waiting, downloading or parsing.
function loadingOf( tiles: TilesRenderer ) {

	const s = statsOf( tiles );
	return s.queued + s.downloading + s.parsing;

}
