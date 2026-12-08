import * as THREE from 'three';
import maskUrl from '../../data/clearance-mask.png';
import type { Coordinates } from '../../data/coordinates';
import type { Site } from '../../data/site';
import { MIN_VISIBLE, SNOW_COLOR, type SnowSurface } from './snow-surface';

// M06 ClearanceMask: a virtual clearing of the snow from the wide roadways (spec F05, Gate G5).
//
// Where: src/data/clearance-mask.png, made once by scripts/clearance-mask.py from PLATEAU 渋谷区's
// road model (LOD2): the roadway and its junctions at ground level, 5.5 m wide or more (narrow
// lanes stay buried, as they would be cleared last in snow country). A grayscale image over the
// site's area, north up, 255 where cleared. It is a scenario drawn on the road's shape, not any
// city's real clearing: the screen says so.
//
// How it shows:
//   - the snow layer (M03) leaves out what lies over the mask (snow-surface.ts, per pixel: the
//     terrain's mesh is far coarser than a road);
//   - along the mask's edge stand walls of snow, from the ground up to the snow's depth now, so the
//     cut has its thickness (createClearanceWalls);
//   - on a cleared road the feet stand on the road (M10, snow-grounding.ts).

export type ClearanceMask = {
	texture: THREE.DataTexture, // the mask, red channel, row 0 north
	uvFromScene: THREE.Matrix3, // ( x, z, 1 ) in scene meters → the mask's uv
	clearedAt( x: number, z: number ): boolean, // whether the snow is cleared at a scene point
	edges(): Float32Array[], // the mask's outlines, as scene ( x, z ) pairs
};

export async function loadClearanceMask( { coords, site }: { coords: Coordinates, site: Site } ): Promise<ClearanceMask> {

	// The pixels as they are in the file: no color conversion, which could shift the gray levels.
	const blob = await ( await fetch( maskUrl ) ).blob();
	const bitmap = await createImageBitmap( blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );
	const size = bitmap.width;
	const canvas = new OffscreenCanvas( size, size );
	const ctx = canvas.getContext( '2d' )!;
	ctx.drawImage( bitmap, 0, 0 );
	bitmap.close();
	const rgba = ctx.getImageData( 0, 0, size, size ).data;
	const cells = new Uint8Array( size * size );
	for ( let i = 0; i < cells.length; i ++ ) cells[ i ] = rgba[ i * 4 ];

	const texture = new THREE.DataTexture( cells, size, size, THREE.RedFormat, THREE.UnsignedByteType );
	texture.magFilter = THREE.LinearFilter;
	// Mipmapped: far off, the narrow roads fade back under the snow rather than shimmer.
	texture.minFilter = THREE.LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.needsUpdate = true;

	// The image spans the area in latitude and longitude, which over 800 m maps to the scene's
	// ground as an affine map (to well under a centimeter): from three corners.
	const [ west, south, east, north ] = site.area;
	const o = coords.toLocal( north, west, 0 );
	const toEast = coords.toLocal( north, east, 0 ).sub( o );
	const toSouth = coords.toLocal( south, west, 0 ).sub( o );
	const sceneFromUv = new THREE.Matrix3().set(
		toEast.x, toSouth.x, o.x,
		toEast.z, toSouth.z, o.z,
		0, 0, 1,
	);
	const uvFromScene = sceneFromUv.clone().invert();

	// The mask's value at a point in pixels (texel centers at +0.5), interpolated as the GPU does.
	function sample( px: number, py: number ) {

		const fx = px - 0.5, fy = py - 0.5;
		const x0 = Math.floor( fx ), y0 = Math.floor( fy );
		const tx = fx - x0, ty = fy - y0;
		const at = ( x: number, y: number ) => cells[ THREE.MathUtils.clamp( y, 0, size - 1 ) * size + THREE.MathUtils.clamp( x, 0, size - 1 ) ];
		const top = at( x0, y0 ) * ( 1 - tx ) + at( x0 + 1, y0 ) * tx;
		const bottom = at( x0, y0 + 1 ) * ( 1 - tx ) + at( x0 + 1, y0 + 1 ) * tx;
		return ( top * ( 1 - ty ) + bottom * ty ) / 255;

	}

	const uv = new THREE.Vector3();
	function clearedAt( x: number, z: number ) {

		uv.set( x, z, 1 ).applyMatrix3( uvFromScene );
		if ( uv.x < 0 || uv.x > 1 || uv.y < 0 || uv.y > 1 ) return false;
		return sample( uv.x * size, uv.y * size ) >= 0.5;

	}

	function edges() {

		const p = new THREE.Vector3();
		return outlines( cells, size ).map( line => {

			const out = new Float32Array( line.length );
			for ( let i = 0; i < line.length; i += 2 ) {

				p.set( line[ i ] / size, line[ i + 1 ] / size, 1 ).applyMatrix3( sceneFromUv );
				out[ i ] = p.x;
				out[ i + 1 ] = p.y;

			}

			return out;

		} );

	}

	return { texture, uvFromScene, clearedAt, edges };

}

// The outlines of the mask's cleared parts, in pixels, simplified: marching squares between texel
// centers, the segments joined into lines, each line thinned (Douglas–Peucker) to within TOLERANCE.
const TOLERANCE = 0.35; // px, about 14 cm

function outlines( cells: Uint8Array, size: number ): number[][] {

	const inside = ( i: number, j: number ) => cells[ j * size + i ] >= 128;
	// Each crossing lies on the edge between two texel centers, at its middle: an edge's id is
	// 2 × (its first texel's index), +1 when it runs down (south) rather than across (east).
	const across = ( i: number, j: number ) => ( j * size + i ) * 2;
	const down = ( i: number, j: number ) => ( j * size + i ) * 2 + 1;
	const ends: number[] = []; // the segments, two edge ids each
	for ( let j = 0; j < size - 1; j ++ ) {

		for ( let i = 0; i < size - 1; i ++ ) {

			const a = inside( i, j ), b = inside( i + 1, j ), c = inside( i + 1, j + 1 ), d = inside( i, j + 1 );
			if ( a === b && b === c && c === d ) continue;
			const top = across( i, j ), right = down( i + 1, j ), bottom = across( i, j + 1 ), left = down( i, j );
			if ( a === c && b === d ) {

				// A saddle: two corners each side, diagonally. Cut off the cleared corners.
				if ( a ) ends.push( top, left, right, bottom );
				else ends.push( top, right, bottom, left );
				continue;

			}

			const crossed: number[] = [];
			if ( a !== b ) crossed.push( top );
			if ( b !== c ) crossed.push( right );
			if ( c !== d ) crossed.push( bottom );
			if ( d !== a ) crossed.push( left );
			ends.push( crossed[ 0 ], crossed[ 1 ] );

		}

	}

	// The segments at each edge (one or two).
	const at = new Map<number, number[]>();
	for ( let s = 0; s < ends.length / 2; s ++ ) {

		for ( const e of [ ends[ s * 2 ], ends[ s * 2 + 1 ] ] ) {

			const list = at.get( e );
			if ( list ) list.push( s );
			else at.set( e, [ s ] );

		}

	}

	const used = new Uint8Array( ends.length / 2 );
	// From edge `e`, along the segments not used yet, collecting the edges passed.
	function walk( e: number, into: number[] ) {

		for ( ;; ) {

			const next = at.get( e )?.find( s => ! used[ s ] );
			if ( next === undefined ) return;
			used[ next ] = 1;
			e = ends[ next * 2 ] === e ? ends[ next * 2 + 1 ] : ends[ next * 2 ];
			into.push( e );

		}

	}

	const point = ( e: number ): [ number, number ] => {

		const texel = e >> 1;
		const i = texel % size, j = ( texel - i ) / size;
		// Texel centers are at +0.5; the crossing is halfway to the next one.
		return e & 1 ? [ i + 0.5, j + 1 ] : [ i + 1, j + 0.5 ];

	};

	const lines: number[][] = [];
	for ( let s = 0; s < used.length; s ++ ) {

		if ( used[ s ] ) continue;
		used[ s ] = 1;
		const forward = [ ends[ s * 2 + 1 ] ];
		walk( forward[ 0 ], forward );
		const backward: number[] = [];
		walk( ends[ s * 2 ], backward );
		const ids = [ ...backward.reverse(), ends[ s * 2 ], ...forward ];
		lines.push( simplify( ids.map( point ) ).flat() );

	}

	return lines;

}

// Douglas–Peucker, iterative.
function simplify( points: [ number, number ][] ): [ number, number ][] {

	if ( points.length < 3 ) return points;
	const keep = new Uint8Array( points.length );
	keep[ 0 ] = keep[ points.length - 1 ] = 1;
	const stack: [ number, number ][] = [ [ 0, points.length - 1 ] ];
	while ( stack.length ) {

		const [ first, last ] = stack.pop()!;
		const [ ax, ay ] = points[ first ], [ bx, by ] = points[ last ];
		const dx = bx - ax, dy = by - ay;
		const length = Math.hypot( dx, dy );
		let far = - 1, farthest = TOLERANCE;
		for ( let k = first + 1; k < last; k ++ ) {

			const [ px, py ] = points[ k ];
			// Distance from the chord (or from its start, for a closed line whose ends meet).
			const d = length > 0 ? Math.abs( dx * ( py - ay ) - dy * ( px - ax ) ) / length : Math.hypot( px - ax, py - ay );
			if ( d > farthest ) {

				farthest = d;
				far = k;

			}

		}

		if ( far < 0 ) continue;
		keep[ far ] = 1;
		stack.push( [ first, far ], [ far, last ] );

	}

	return points.filter( ( _, k ) => keep[ k ] );

}

// The walls of snow along the mask's edges: from below the ground up to the ground plus the snow's
// depth now (the snow surface's shared uniform, so the walls rise and fall with the snow and
// nothing is rebuilt). Each faces the cleared side, where it is seen from. One mesh, one draw call.
//
// The walls stand on the loaded elevation data. They are built once the first load is in, and
// stood again on the finer ground whenever more of the terrain has loaded.

const SINK = 1; // m below the ground: the terrain's mesh can lie a little under the elevation data
const FACE_TEST = 0.5; // m to either side of a wall, to see which side is cleared
const RESTAND_PER_FRAME = 4000; // wall columns stood again a frame, after more terrain has loaded

export function createClearanceWalls( { mask, snow, scene, terrain, groundHeightAt }: {
	mask: ClearanceMask,
	snow: SnowSurface,
	scene: THREE.Scene,
	terrain: THREE.EventDispatcher<{ 'tiles-load-end': object }>, // fires when more has loaded
	groundHeightAt: ( x: number, z: number ) => number | null, // from the loaded elevation, no raycast
} ) {

	const material = new THREE.MeshLambertMaterial( { color: SNOW_COLOR } );
	material.onBeforeCompile = shader => {

		shader.uniforms.snowLift = snow.uniforms.snowLift;
		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nattribute float aTop;\nuniform float snowLift;' )
			.replace( '#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += snowLift * aTop;' );

	};
	material.customProgramCacheKey = () => 'clearance-wall';

	let mesh: THREE.Mesh | null = null;
	let columns: Float32Array | null = null; // ( x, z ) per wall column: two vertices, bottom and top
	let enabled = false;
	let sinceTry = Infinity;
	let restandFrom = - 1; // the next column to stand again, or -1 when none are due

	// Built once the ground is known under every wall column.
	function build() {

		const segments: number[] = []; // x0, z0, x1, z1 per wall, facing the cleared side
		for ( const line of mask.edges() ) {

			for ( let k = 0; k + 3 < line.length; k += 2 ) {

				let x0 = line[ k ], z0 = line[ k + 1 ], x1 = line[ k + 2 ], z1 = line[ k + 3 ];
				const dx = x1 - x0, dz = z1 - z0;
				const length = Math.hypot( dx, dz );
				if ( length < 1e-3 ) continue;
				// The quad (p0 bottom, p1 bottom, p1 top, p0 top) faces ( -dz, 0, dx ). Turn it to the
				// cleared side.
				const nx = - dz / length * FACE_TEST, nz = dx / length * FACE_TEST;
				const mx = ( x0 + x1 ) / 2, mz = ( z0 + z1 ) / 2;
				if ( ! mask.clearedAt( mx + nx, mz + nz ) && mask.clearedAt( mx - nx, mz - nz ) ) [ x0, z0, x1, z1 ] = [ x1, z1, x0, z0 ];
				segments.push( x0, z0, x1, z1 );

			}

		}

		const count = segments.length / 4;
		const cols = new Float32Array( count * 4 ); // each wall's two columns, not shared, for flat shading
		cols.set( segments );
		const positions = new Float32Array( count * 4 * 3 );
		if ( ! stand( cols, positions, 0, count * 2 ) ) return false;

		const normals = new Float32Array( count * 4 * 3 );
		const tops = new Float32Array( count * 4 );
		const index = new Uint32Array( count * 6 );
		for ( let w = 0; w < count; w ++ ) {

			const dx = segments[ w * 4 + 2 ] - segments[ w * 4 ], dz = segments[ w * 4 + 3 ] - segments[ w * 4 + 1 ];
			const length = Math.hypot( dx, dz );
			for ( let v = 0; v < 4; v ++ ) normals.set( [ - dz / length, 0, dx / length ], ( w * 4 + v ) * 3 );
			// Vertices: column 0 bottom, column 0 top, column 1 bottom, column 1 top.
			tops.set( [ 0, 1, 0, 1 ], w * 4 );
			const b0 = w * 4, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
			index.set( [ b0, b1, t1, b0, t1, t0 ], w * 6 );

		}

		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute( 'position', new THREE.BufferAttribute( positions, 3 ) );
		geometry.setAttribute( 'normal', new THREE.BufferAttribute( normals, 3 ) );
		geometry.setAttribute( 'aTop', new THREE.BufferAttribute( tops, 1 ) );
		geometry.setIndex( new THREE.BufferAttribute( index, 1 ) );
		mesh = new THREE.Mesh( geometry, material );
		mesh.name = 'clearance-walls';
		// Its bounds are without the snow's lift; it spans the town and is nearly always in view.
		mesh.frustumCulled = false;
		mesh.visible = false;
		scene.add( mesh );
		columns = cols;
		terrain.addEventListener( 'tiles-load-end', () => {

			restandFrom = 0;

		} );
		return true;

	}

	// Stands columns [from, to) on the ground: false (and nothing changed) if any lacks the ground.
	function stand( cols: Float32Array, positions: Float32Array, from: number, to: number, strict = true ) {

		const grounds = new Float32Array( to - from );
		for ( let c = from; c < to; c ++ ) {

			const g = groundHeightAt( cols[ c * 2 ], cols[ c * 2 + 1 ] );
			if ( g === null ) {

				if ( strict ) return false;
				grounds[ c - from ] = positions[ c * 6 + 4 ]; // keep where it was (its top, at the ground)
				continue;

			}

			grounds[ c - from ] = g;

		}

		for ( let c = from; c < to; c ++ ) {

			const x = cols[ c * 2 ], z = cols[ c * 2 + 1 ], g = grounds[ c - from ];
			positions.set( [ x, g - SINK, z, x, g, z ], c * 6 );

		}

		return true;

	}

	function update( dt: number ) {

		if ( ! mesh ) {

			sinceTry += dt;
			if ( sinceTry < 1 ) return;
			sinceTry = 0;
			build();
			return;

		}

		mesh.visible = enabled && snow.currentDepthMeters() >= MIN_VISIBLE && ! snow.hidden();
		if ( restandFrom < 0 || ! columns ) return;
		const position = mesh.geometry.getAttribute( 'position' ) as THREE.BufferAttribute;
		const total = columns.length / 2;
		const to = Math.min( restandFrom + RESTAND_PER_FRAME, total );
		stand( columns, position.array as Float32Array, restandFrom, to, false );
		restandFrom = to < total ? to : - 1;
		if ( restandFrom < 0 ) position.needsUpdate = true;

	}

	return {
		update,
		setEnabled( on: boolean ) {

			enabled = on;

		},
		triangles: () => ( mesh ? mesh.geometry.index!.count / 3 : 0 ),
	};

}

export type ClearanceWalls = ReturnType<typeof createClearanceWalls>;
