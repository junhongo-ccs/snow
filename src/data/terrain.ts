import * as THREE from 'three';
import { TilesRenderer, type OBB } from '3d-tiles-renderer/three';
import { LoadRegionPlugin, OBBRegion, TerrainRGBMeshPlugin, XYZTilesOverlay } from '3d-tiles-renderer/three/plugins';

// The ground: GSI elevation tiles made into terrain, with a GSI map draped over it.
// Taken from naisui-3d (src/terrain.ts), without Google's tiles.

// GSI elevation PNG tiles (https://maps.gsi.go.jp/development/demtile.html).
// Encoding: x = R·2^16 + G·2^8 + B; h = x·0.01 m, two's complement at 2^23, and 2^23 = no data.
class GSITerrainPlugin extends TerrainRGBMeshPlugin {

	geoidHeight: number;

	constructor( options: ConstructorParameters<typeof TerrainRGBMeshPlugin>[ 0 ] & { geoidHeight: number } ) {

		super( options );
		this.geoidHeight = options.geoidHeight;

	}

	// GSI heights are above the geoid; PLATEAU tiles are above the ellipsoid.
	decodeElevation( r: number, g: number, b: number ): number {

		const x = r * 65536 + g * 256 + b;
		if ( x === 8388608 ) return this.geoidHeight;
		const h = ( x < 8388608 ? x : x - 16777216 ) * 0.01;
		return h + this.geoidHeight;

	}

}

// The terrain plugin hands the GPU the elevations as 32-bit floats, blended between pixels. Blending
// those takes an extension (OES_texture_float_linear). On a GPU without it every elevation reads as
// 0: the ground and its snow lay flat some 50 m under the buildings, as on the user's iPhone
// (2026-12-16; the same picture on a PC with the extension held back). 16-bit floats blend on every
// WebGL 2 GPU, in steps of 3 to 6 cm at Shibuya's heights. Only what is drawn changes: the plugin
// keeps its own 32-bit copy, which the heights for walking are read from.
class HalfFloatGroundPlugin {

	name = 'HALF_FLOAT_GROUND_PLUGIN';

	processTileModel( tile: THREE.Object3D ) {

		tile.traverse( obj => {

			const material = ( obj as THREE.Mesh ).material as THREE.MeshLambertMaterial | undefined;
			const full = material?.displacementMap;
			if ( ! material || ! full ) return;
			const { data, width, height } = full.image as { data: Float32Array, width: number, height: number };
			const half = new THREE.DataTexture( Uint16Array.from( data, THREE.DataUtils.toHalfFloat ), width, height, THREE.RedFormat, THREE.HalfFloatType );
			half.minFilter = half.magFilter = THREE.LinearFilter;
			half.offset.copy( full.offset );
			half.repeat.copy( full.repeat );
			half.needsUpdate = true;
			material.displacementMap = half;
			if ( material.bumpMap ) material.bumpMap = half;

		} );

	}

}

const GSI_XYZ = 'https://cyberjapandata.gsi.go.jp/xyz/';
// The 1 m DEM from aerial laser survey (z16, about 2 m a pixel). It covers the crossing (checked
// 2026-12-07). The ordinary 10 m one runs meters above the real ground in valleys like Shibuya's,
// which would bury the street under the buildings' feet.
const LASER_DEM = { url: `${ GSI_XYZ }dem1a_png/`, maxZoom: 16 };
const IS_DEM = /\/dem\w*_png\//;

// A 256 px PNG filled with one color.
function solidTile( color: string ): Promise<Blob> {

	const canvas = new OffscreenCanvas( 256, 256 );
	const ctx = canvas.getContext( '2d' )!;
	ctx.fillStyle = color;
	ctx.fillRect( 0, 0, 256, 256 );
	return canvas.convertToBlob( { type: 'image/png' } );

}

// GSI answers 404 (with an XML body) for tiles it doesn't have (DEM tiles with no data, z0–1 of
// the maps). Either miss fails the whole terrain tile, the root included, so nothing shows. The
// terrain plugin and the overlay use the global fetch, so swap the misses: DEM for a "no data"
// tile, maps for a plain light gray one. The 404s still show in the console; that is expected.
let noDataTile: Promise<Blob> | null = null;
let blankTile: Promise<Blob> | null = null;
const nativeFetch = window.fetch.bind( window );
window.fetch = async ( input, init ) => {

	const res = await nativeFetch( input, init );
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	if ( res.ok || ! url.startsWith( GSI_XYZ ) ) return res;

	const tile = IS_DEM.test( url ) ? ( noDataTile ??= solidTile( 'rgb(128,0,0)' ) ) : ( blankTile ??= solidTile( '#c9ccc4' ) );
	return new Response( await tile, { headers: { 'Content-Type': 'image/png' } } );

};

export const BASE_MAPS = {
	photo: { label: '航空写真', url: `${ GSI_XYZ }seamlessphoto/{z}/{x}/{y}.jpg`, levels: 18 },
	pale: { label: '淡色地図', url: `${ GSI_XYZ }pale/{z}/{x}/{y}.png`, levels: 18 },
	std: { label: '標準地図', url: `${ GSI_XYZ }std/{z}/{x}/{y}.png`, levels: 18 },
} as const;

export type BaseMapKey = keyof typeof BASE_MAPS;

// Load and show only the tiles inside `area` (an OBB in ECEF). Unbounded, a view toward the
// horizon asks for thousands of tiles out to the edge of the globe, and they tie up the queue the
// buildings share. The region's error target is infinite, so only the camera decides how fine to
// load; the region just masks. With `whole`, all of it is loaded at its finest, wherever the camera
// looks, and stays: nothing is left to load on looking round.
export function maskTo( tiles: TilesRenderer, area: OBB, whole = false ) {

	const region = new LoadRegionPlugin();
	region.addRegion( new OBBRegion( { obb: area, mask: true, errorTarget: whole ? 0 : Infinity } ) );
	tiles.registerPlugin( region );

}

export function createTerrain( geoidHeight: number, baseMap: BaseMapKey, area: OBB, whole = false, halfFloat = false ) {

	const tiles = new TilesRenderer();
	maskTo( tiles, area, whole );
	const plugin = new GSITerrainPlugin( {
		url: `${ LASER_DEM.url }{z}/{x}/{y}.png`,
		maxZoom: LASER_DEM.maxZoom,
		geoidHeight,
		overlay: new XYZTilesOverlay( BASE_MAPS[ baseMap ] ),
		applyOverlayTexture: true,
	} );
	tiles.registerPlugin( plugin );
	if ( halfFloat ) tiles.registerPlugin( new HalfFloatGroundPlugin() );
	// The elevation above the geoid at a point (degrees), read from the loaded elevation data:
	// no raycast, so cheap enough to call every frame. Null where none is loaded yet.
	const DEG = Math.PI / 180;
	function elevationAt( lat: number, lon: number ): number | null {

		const h = plugin.sampleCartographicElevation( lat * DEG, lon * DEG );
		return h === null ? null : h - geoidHeight;

	}

	return { tiles, elevationAt };

}
