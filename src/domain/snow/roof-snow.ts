import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer/three';
import { SNOW_COLOR, type SnowSurface } from './snow-surface';

// Snow on the buildings, as deep as on the ground (the snow surface's depth and whiteness), in
// two parts:
//
// 1. Every face that looks up (roofs, eaves, ledges) whitens as the snow deepens, in the
//    buildings' own shaders. Without it the ground lay white under bare roofs, and the town didn't
//    read as snowed in (seen on the Quest, 2026-12-07).
// 2. A slab of snow on each roof: the faces that look up, raised by the depth, with sides standing
//    along the roofs' outer edges, so the snow shows its thickness from the side too. Built once
//    as each building tile loads; the depth itself is a shared uniform, so changing it rebuilds
//    nothing (spec F02).
//
// A face's upness is its normal's height in the scene (y is up). In the shaders that is the
// normal turned back from view space (normal · viewMatrix); on the CPU, the scene's up turned into
// the mesh's own frame.

// Upness (normal.y) from which a face starts to whiten, and by which it is fully white. A level
// roof is 1; a 35° pitched roof 0.82; a wall 0.
const UP_FROM = 0.5;
const UP_FULL = 0.8;
// Faces at least this level get a slab (about 37° and flatter). Steeper ones only whiten.
const SLAB_UP = 0.8;
const MIN_VISIBLE = 0.01; // m: below this depth the slabs hide (their tops would fight the roofs)
// Vertices this close are the same point, for finding which roof edges are outer edges. PLATEAU
// 渋谷区 2025's meshes give every triangle its own three vertices.
const WELD = 0.01; // m
// An edge shared by one roof triangle can still have roof right outside it: where triangles meet at
// a T (one's edge along two of another's), or where a neighbor's roof begins. A side is built only
// where, just outside the edge, there is no roof at least about as high: the slab steps down or
// ends there. Without this test 43% of the roof edges counted as outer, and their hidden sides
// took 204k triangles against the tops' 79k (2026-12-07).
const PROBE = 0.05; // m outside the edge's middle
const SAME_HEIGHT = 0.3; // m: a roof this little lower, or higher, counts as covering the edge
const CELL = 2; // m: grid cells for finding the roof triangles near a point

// A mesh's outer roof edges, in its own frame, six numbers each: from (x, y, z), to (x, y, z). The
// roof lies to the left of from → to seen from above, and outside it, to the right, the roof steps
// down or ends (the slab's side stands there). Numbers, not vectors: kept for every loaded mesh.
export type RoofEdges = Float32Array;

export function addRoofSnow( { tiles, snow, toScene, maxThickness = Infinity }: {
	tiles: TilesRenderer, // buildings, or bridges: anything with faces that look up
	// m: the slabs grow with the snow up to this. Thin things (sign tops, poles) can't hold a deep
	// slab: at the ground's depth the street furniture's slabs stood up like flags (2026-12-07).
	maxThickness?: number,
	snow: SnowSurface,
	toScene: THREE.Matrix4, // the tiles' frame (ECEF) to the scene's (coordinates.ts, world.matrix)
} ) {

	// ─── 1. whitening ───────────────────────────────────────────────────────
	const whitened = new WeakSet<THREE.Material>();

	function whiten( material: THREE.Material ) {

		if ( whitened.has( material ) ) return; // the plain buildings share one material
		whitened.add( material );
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

	// ─── 2. slabs ───────────────────────────────────────────────────────────
	// One material for every slab: snow's color, the top vertices (aTop = 1) raised by the depth
	// along the scene's up in the mesh's frame (the model matrix has no scale, so its transpose
	// turns the scene's up back into the mesh's frame).
	const slabMaterial = new THREE.MeshLambertMaterial( { color: SNOW_COLOR } );
	slabMaterial.onBeforeCompile = shader => {

		shader.uniforms.snowLift = slabLift;
		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nattribute float aTop;\nuniform float snowLift;' )
			.replace( '#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize( transpose( mat3( modelMatrix ) ) * vec3( 0.0, 1.0, 0.0 ) ) * snowLift * aTop;' );

	};
	slabMaterial.customProgramCacheKey = () => 'roof-snow-slab';
	slabMaterial.visible = false;
	// The slabs' thickness: the snow's depth, up to maxThickness.
	const slabLift = { value: 0 };

	const toMesh = new THREE.Matrix4();
	const toMeshNormal = new THREE.Matrix3();
	function upInMesh( mesh: THREE.Mesh ) {

		// The tile isn't in the scene yet: its own matrices up to the tile, then into the scene.
		mesh.updateWorldMatrix( true, false );
		toMesh.multiplyMatrices( toScene, mesh.matrixWorld );
		return new THREE.Vector3( 0, 1, 0 ).applyMatrix3( toMeshNormal.setFromMatrix4( toMesh ).invert() ).normalize();

	}

	// Each mesh's outer edges, kept for what sits on them (santa.ts).
	const edgesOf = new WeakMap<THREE.Mesh, RoofEdges>();

	// The slab for a mesh's roofs, or null if it has none; with its outer edges.
	function buildSlab( geometry: THREE.BufferGeometry, up: THREE.Vector3 ): { slab: THREE.BufferGeometry, edges: RoofEdges } | null {

		const position = geometry.getAttribute( 'position' );
		const index = geometry.getIndex();
		const triangles = ( index ? index.count : position.count ) / 3;
		const corner = ( t: number, k: number ) => ( index ? index.getX( 3 * t + k ) : 3 * t + k );

		// Weld the corners by position, so neighboring roof triangles share their edges.
		const ids = new Map<string, number>();
		const points: THREE.Vector3[] = [];
		function weld( i: number ) {

			const x = position.getX( i ), y = position.getY( i ), z = position.getZ( i );
			const key = `${ Math.round( x / WELD ) },${ Math.round( y / WELD ) },${ Math.round( z / WELD ) }`;
			let id = ids.get( key );
			if ( id === undefined ) {

				id = points.length;
				ids.set( key, id );
				points.push( new THREE.Vector3( x, y, z ) );

			}

			return id;

		}

		const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
		const roofs: [ number, number, number ][] = [];
		for ( let t = 0; t < triangles; t ++ ) {

			a.fromBufferAttribute( position, corner( t, 0 ) );
			b.fromBufferAttribute( position, corner( t, 1 ) );
			c.fromBufferAttribute( position, corner( t, 2 ) );
			const normal = b.sub( a ).cross( c.sub( a ) );
			const length = normal.length();
			if ( length === 0 || normal.dot( up ) / length < SLAB_UP ) continue;
			roofs.push( [ weld( corner( t, 0 ) ), weld( corner( t, 1 ) ), weld( corner( t, 2 ) ) ] );

		}

		if ( roofs.length === 0 ) return null;

		// An outer edge belongs to one roof triangle only. Kept in its triangle's winding: the
		// triangles wind counterclockwise seen from above, so the roof is to the left of a → b and
		// the outside to the right.
		const edges = new Map<number, { from: number, to: number, count: number }>();
		for ( const tri of roofs ) {

			for ( let k = 0; k < 3; k ++ ) {

				const from = tri[ k ], to = tri[ ( k + 1 ) % 3 ];
				const key = Math.min( from, to ) * 2 ** 26 + Math.max( from, to );
				const edge = edges.get( key );
				if ( edge ) edge.count ++;
				else edges.set( key, { from, to, count: 1 } );

			}

		}

		// The roofs on a grid in the roof plane, for finding which roof (if any) is at a point.
		const across = new THREE.Vector3( 1, 0, 0 );
		if ( Math.abs( across.dot( up ) ) > 0.9 ) across.set( 0, 1, 0 );
		const u = across.cross( up ).normalize();
		const w = new THREE.Vector3().crossVectors( up, u );
		const plane = points.map( p => [ p.dot( u ), p.dot( w ), p.dot( up ) ] );
		const grid = new Map<string, number[]>();
		roofs.forEach( ( tri, i ) => {

			const xs = tri.map( id => plane[ id ][ 0 ] ), ys = tri.map( id => plane[ id ][ 1 ] );
			for ( let gx = Math.floor( Math.min( ...xs ) / CELL ); gx <= Math.floor( Math.max( ...xs ) / CELL ); gx ++ ) {

				for ( let gy = Math.floor( Math.min( ...ys ) / CELL ); gy <= Math.floor( Math.max( ...ys ) / CELL ); gy ++ ) {

					const key = `${ gx },${ gy }`;
					const cell = grid.get( key );
					if ( cell ) cell.push( i );
					else grid.set( key, [ i ] );

				}

			}

		} );

		// The height of the roof at (x, y) in the roof plane, the highest if several, or -Infinity.
		function roofHeightAt( x: number, y: number ) {

			let best = - Infinity;
			for ( const i of grid.get( `${ Math.floor( x / CELL ) },${ Math.floor( y / CELL ) }` ) ?? [] ) {

				const [ p, q, r ] = roofs[ i ].map( id => plane[ id ] );
				const d = ( q[ 1 ] - r[ 1 ] ) * ( p[ 0 ] - r[ 0 ] ) + ( r[ 0 ] - q[ 0 ] ) * ( p[ 1 ] - r[ 1 ] );
				if ( d === 0 ) continue;
				const l1 = ( ( q[ 1 ] - r[ 1 ] ) * ( x - r[ 0 ] ) + ( r[ 0 ] - q[ 0 ] ) * ( y - r[ 1 ] ) ) / d;
				const l2 = ( ( r[ 1 ] - p[ 1 ] ) * ( x - r[ 0 ] ) + ( p[ 0 ] - r[ 0 ] ) * ( y - r[ 1 ] ) ) / d;
				const l3 = 1 - l1 - l2;
				if ( l1 < 0 || l2 < 0 || l3 < 0 ) continue;
				best = Math.max( best, l1 * p[ 2 ] + l2 * q[ 2 ] + l3 * r[ 2 ] );

			}

			return best;

		}

		const outer = [ ...edges.values() ].filter( ( { from, to, count } ) => {

			if ( count !== 1 ) return false;
			const p = plane[ from ], q = plane[ to ];
			const dx = q[ 0 ] - p[ 0 ], dy = q[ 1 ] - p[ 1 ];
			const length = Math.hypot( dx, dy );
			if ( length === 0 ) return false;
			// Outside is to the right of from → to, seen from above.
			const x = ( p[ 0 ] + q[ 0 ] ) / 2 + dy / length * PROBE;
			const y = ( p[ 1 ] + q[ 1 ] ) / 2 - dx / length * PROBE;
			return roofHeightAt( x, y ) < ( p[ 2 ] + q[ 2 ] ) / 2 - SAME_HEIGHT;

		} );
		const vertexCount = roofs.length * 3 + outer.length * 6;
		const positions = new Float32Array( vertexCount * 3 );
		const normals = new Float32Array( vertexCount * 3 );
		const tops = new Float32Array( vertexCount );
		let v = 0;
		function put( p: THREE.Vector3, n: THREE.Vector3, top: number ) {

			p.toArray( positions, v * 3 );
			n.toArray( normals, v * 3 );
			tops[ v ] = top;
			v ++;

		}

		// The top: the roofs, all raised.
		for ( const tri of roofs ) for ( const id of tri ) put( points[ id ], up, 1 );

		// The sides: a wall from the roof up to the top along each outer edge, facing out.
		const outward = new THREE.Vector3();
		for ( const { from, to } of outer ) {

			const p = points[ from ], q = points[ to ];
			outward.subVectors( q, p ).cross( up ).normalize();
			put( p, outward, 0 ); put( q, outward, 0 ); put( q, outward, 1 );
			put( p, outward, 0 ); put( q, outward, 1 ); put( p, outward, 1 );

		}

		const slab = new THREE.BufferGeometry();
		slab.setAttribute( 'position', new THREE.BufferAttribute( positions, 3 ) );
		slab.setAttribute( 'normal', new THREE.BufferAttribute( normals, 3 ) );
		slab.setAttribute( 'aTop', new THREE.BufferAttribute( tops, 1 ) );
		// The bounds before raising: grow them by the deepest snow, so the camera doesn't cull it.
		slab.computeBoundingSphere();
		slab.boundingSphere!.radius += 3;
		const outerEdges = new Float32Array( outer.length * 6 );
		outer.forEach( ( { from, to }, i ) => {

			points[ from ].toArray( outerEdges, i * 6 );
			points[ to ].toArray( outerEdges, i * 6 + 3 );

		} );
		return { slab, edges: outerEdges };

	}

	// After M01's own load-model listener, which sets the buildings' materials and indexes their
	// meshes for raycasts (it was added first, and listeners run in order).
	tiles.addEventListener( 'load-model', ( { scene: model }: { scene: THREE.Object3D } ) => {

		const meshes: THREE.Mesh[] = [];
		model.traverse( obj => {

			if ( ( obj as THREE.Mesh ).isMesh ) meshes.push( obj as THREE.Mesh );

		} );

		for ( const mesh of meshes ) {

			whiten( mesh.material as THREE.Material );
			const built = buildSlab( mesh.geometry, upInMesh( mesh ) );
			if ( ! built ) continue;
			edgesOf.set( mesh, built.edges );
			const slab = new THREE.Mesh( built.slab, slabMaterial );
			slab.name = 'roof-snow-slab';
			// Not for the feet's raycasts: M10 finds the roof below and adds the depth itself.
			slab.raycast = () => {};
			mesh.add( slab );

		}

	} );

	// The slabs' geometry is made here, after the tile renderer collected the tile's own for
	// disposal: dispose of it with the tile.
	tiles.addEventListener( 'dispose-model', ( { scene: model }: { scene: THREE.Object3D } ) => model.traverse( obj => {

		if ( obj.name === 'roof-snow-slab' ) ( obj as THREE.Mesh ).geometry.dispose();

	} ) );

	// Call once a frame: the slabs show when there is snow.
	function update() {

		slabMaterial.visible = snow.currentDepthMeters() >= MIN_VISIBLE;
		slabLift.value = Math.min( snow.currentDepthMeters(), maxThickness );

	}

	// A mesh's outer roof edges (RoofEdges), none if it has no roofs or isn't a loaded tile's.
	const noEdges: RoofEdges = new Float32Array( 0 );
	const outerEdges = ( mesh: THREE.Mesh ): RoofEdges => edgesOf.get( mesh ) ?? noEdges;

	// How high the slabs' tops stand over the roofs now (m).
	const thickness = () => slabLift.value;

	return { update, outerEdges, thickness };

}

export type RoofSnow = ReturnType<typeof addRoofSnow>;
