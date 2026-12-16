import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';

// The buildings as walls to someone walking the street on a PC or a phone (street-view.ts).
// Without it the user walked straight into them (the user's iPhone, 2026-12-16): only the floor
// under the feet was measured.
//
// The body is an upright capsule, kept off every wall it comes near by pushing it straight away
// from it, level. Pushed off at an angle it goes on along the wall, rather than stopping dead. A
// long move (a click across the street) goes in steps too short to jump through a wall.
//
// - What is lower than STEP isn't a wall: the feet step onto it (snow-grounding.ts).
// - Nor is what is over the head: a bridge or an overhang is walked under.
// - Nor is a wall seen from behind. The buildings are solid boxes, so that means standing inside
//   one (an old link may open there): the user can walk out.

const RADIUS = 0.5; // m kept from a wall. The camera's near plane is 0.1 m off: nothing is cut open
const STEP = 0.5; // m over the feet
const HEAD = 2; // m over the feet
const STRIDE = RADIUS / 2; // m, the longest step at once
const LEVEL = 0.7; // a normal's height from which a face (flatter than 45°) is a floor, roof or ceiling
const TOUCH = 0.001; // m nearer than RADIUS that still counts as off the wall (rounding)
const PASSES = 5; // pushed off one wall into another, in a corner: again, a few times
const CROSSING_HEIGHTS = [ 0.6, 1.6 ]; // m over the feet, where a wall in the way is looked for
const MARGIN = 0.2; // m kept from a wall in a gap too narrow to keep RADIUS

export type Walls = {
	// Moves `feet` by (dx, dz) as far as the walls let it.
	move( feet: THREE.Vector3, dx: number, dz: number ): void,
};

// `meshes`: the buildings' meshes around the user now, each with its bounds tree, in place.
export function createWalls( meshes: () => THREE.Mesh[] ): Walls {

	const body = new THREE.Line3();
	const local = new THREE.Line3();
	const toLocal = new THREE.Matrix4();
	const reach = new THREE.Box3();
	const onWall = new THREE.Vector3();
	const onBody = new THREE.Vector3();
	const normal = new THREE.Vector3(), level = new THREE.Vector3();
	const push = new THREE.Vector3();

	const treeOf = ( mesh: THREE.Mesh ) => ( mesh.geometry as THREE.BufferGeometry & { boundsTree?: MeshBVH } ).boundsTree;

	// Pushes `feet` off the walls nearer than RADIUS. Whether any was.
	function pushOff( feet: THREE.Vector3, near: THREE.Mesh[] ) {

		let pushed = false;
		for ( const mesh of near ) {

			const bvh = treeOf( mesh );
			if ( ! bvh ) continue;
			body.start.copy( feet ).y += STEP + RADIUS;
			body.end.copy( feet ).y += HEAD - RADIUS;
			local.copy( body ).applyMatrix4( toLocal.copy( mesh.matrixWorld ).invert() );
			reach.setFromPoints( [ local.start, local.end ] ).expandByScalar( RADIUS );
			bvh.shapecast( {
				intersectsBounds: box => box.intersectsBox( reach ),
				intersectsTriangle: triangle => {

					// Most faces fall out here, before the costly part: out of reach of the body, seen from
					// behind, or no wall.
					triangle.getNormal( normal );
					const from = onWall.subVectors( local.start, triangle.a ).dot( normal );
					const to = onWall.subVectors( local.end, triangle.a ).dot( normal );
					if ( Math.min( from, to ) >= RADIUS || Math.max( from, to ) <= 0 ) return false;
					if ( Math.abs( level.copy( normal ).transformDirection( mesh.matrixWorld ).y ) > LEVEL ) return false;

					const distance = triangle.closestPointToSegment( local, onWall, onBody );
					if ( distance >= RADIUS - TOUCH ) return false;
					push.subVectors( onBody, onWall );
					if ( push.dot( normal ) <= 0 ) return false; // from behind
					push.transformDirection( mesh.matrixWorld ).setY( 0 );
					if ( push.lengthSq() < 1e-6 ) return false;
					push.setLength( RADIUS - distance );
					feet.add( push );
					pushed = true;
					// The next triangles meet the body where it is now.
					push.transformDirection( toLocal ).multiplyScalar( RADIUS - distance );
					local.start.add( push );
					local.end.add( push );
					return false;

				},
			} );

		}

		return pushed;

	}

	// Whether going straight from `from` to `to`, and MARGIN beyond, passes into a wall, at the
	// knees or the eyes.
	const ray = new THREE.Ray();
	function crossesWall( from: THREE.Vector3, to: THREE.Vector3, near: THREE.Mesh[] ) {

		const length = Math.hypot( to.x - from.x, to.z - from.z );
		if ( length < 1e-6 ) return false;
		for ( const height of CROSSING_HEIGHTS ) {

			for ( const mesh of near ) {

				const bvh = treeOf( mesh );
				if ( ! bvh ) continue;
				ray.origin.copy( from ).y += height;
				ray.direction.set( to.x - from.x, 0, to.z - from.z ).normalize();
				ray.applyMatrix4( toLocal.copy( mesh.matrixWorld ).invert() );
				const hit = bvh.raycastFirst( ray, THREE.FrontSide, 0, length + MARGIN );
				if ( hit?.face && Math.abs( level.copy( hit.face.normal ).transformDirection( mesh.matrixWorld ).y ) <= LEVEL ) return true;

			}

		}

		return false;

	}

	// Off every wall near `feet`, which came from `from`. False, and back there, if it can't be: in a
	// corner too tight, or a gap too narrow, where one wall pushes the body through the other.
	const before = new THREE.Vector3();
	function clearOfWalls( feet: THREE.Vector3, from: THREE.Vector3, near: THREE.Mesh[] ) {

		let pass = 0;
		while ( pass <= PASSES && pushOff( feet, near ) ) pass ++;
		if ( pass === 0 || ( pass <= PASSES && ! crossesWall( from, feet, near ) ) ) return true;
		feet.x = from.x;
		feet.z = from.z;
		return false;

	}

	function move( feet: THREE.Vector3, dx: number, dz: number ) {

		const near = meshes();
		// Before the first step too: 下りる may come down nearer a wall than a step is long. Or into a
		// gap too narrow for the body: along it, then, but not into its walls.
		const cramped = ! clearOfWalls( feet, before.copy( feet ), near );
		const steps = Math.max( 1, Math.ceil( Math.hypot( dx, dz ) / STRIDE ) );
		for ( let i = 0; i < steps; i ++ ) {

			before.copy( feet );
			feet.x += dx / steps;
			feet.z += dz / steps;
			if ( cramped ) {

				if ( ! crossesWall( before, feet, near ) ) continue;
				feet.x = before.x;
				feet.z = before.z;
				return;

			}

			if ( ! clearOfWalls( feet, before, near ) ) return;

		}

	}

	return { move };

}
