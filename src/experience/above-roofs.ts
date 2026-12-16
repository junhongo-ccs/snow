import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Keeps the view from above out of the buildings, by lifting it over them. Only the ground was
// looked at before: the view opens 190 m up and 渋谷's tallest roof is at 230 m, and from 上空へ, 60 m
// up, a tower in the way let the user inside it (the user, 2026-12-16).
//
// The user chose going over to stopping at the wall: one wants to stand on a high roof. Run into a
// tower and the view goes up its face like an elevator, held off the wall, looking the same way,
// and comes out over the roof; 地上へ then lands on it. naisui-3d puts the camera over the roof at
// once; 170 m in one frame, there is no telling what happened.
//
// Under a bridge or an overhang is outside, and left alone.

const LEAST_CLIMB = 40; // m/s
const CLIMB_EASE = 4; // of the height left, a second: fast at the foot of a tower, gentle at its top
const STEP_UP = 1; // m: a roof this little higher is stepped over at once, without stopping
// Let go of before the top, the view goes on over the roof by itself, this far: left at its edge,
// 地上へ would miss the roof and go down to the street.
const CARRY = 8; // m
const CARRY_SPEED = 16; // m/s
const STILL = 0.02; // m a frame: less is the last of a glide, not the user going somewhere
const STRIDE = 4; // m between looks along a fast move, so it doesn't skip through a tower
const MOST_LOOKS = 12; // along one move
const JUMP = 60; // m in one frame: the view was set elsewhere, not moved there
const SKY = 5000; // m, over everything

export type Margin = { over: number, aside: number }; // m kept over a roof, and from a wall

export function createAboveRoofs( { camera, controls, bounds, meshes, margin }: {
	camera: THREE.PerspectiveCamera,
	controls: OrbitControls,
	bounds: THREE.Box3, // where the point looked at may be
	meshes: () => THREE.Mesh[], // the buildings' now, each with its bounds tree, in place
	margin: () => Margin,
} ) {

	const before = new THREE.Vector3(); // the camera, a frame ago
	let known = false; // `before` is
	let climbing = false;
	let top = 0; // the height it climbs to
	let carry = 0; // m still to go on over the roof by itself
	const heading = new THREE.Vector3(); // the way the user was going, level, when the wall came
	const move = new THREE.Vector3(), to = new THREE.Vector3();

	const ray = new THREE.Ray();
	const toLocal = new THREE.Matrix4();
	// The first face straight up (1) or down (-1) from a point: its height, and whether it is seen
	// from behind, which is from inside a building. Or null.
	function faceFrom( x: number, y: number, z: number, way: 1 | - 1, near: THREE.Mesh[] ) {

		let distance = Infinity, behind = false;
		for ( const mesh of near ) {

			const bvh = ( mesh.geometry as THREE.BufferGeometry & { boundsTree?: MeshBVH } ).boundsTree;
			if ( ! bvh ) continue;
			ray.origin.set( x, y, z );
			ray.direction.set( 0, way, 0 );
			ray.applyMatrix4( toLocal.copy( mesh.matrixWorld ).invert() );
			const hit = bvh.raycastFirst( ray, THREE.DoubleSide );
			if ( ! hit?.face || hit.distance >= distance ) continue;
			distance = hit.distance;
			behind = hit.face.normal.dot( ray.direction ) > 0;

		}

		return distance === Infinity ? null : { height: y + way * distance, behind };

	}

	// How high the camera must be at a point, if it is in a building there or too near its roof.
	function heightNeeded( x: number, y: number, z: number, over: number, near: THREE.Mesh[] ) {

		if ( faceFrom( x, y, z, 1, near )?.behind ) return ( faceFrom( x, SKY, z, - 1, near )?.height ?? y ) + over;
		const below = faceFrom( x, y, z, - 1, near );
		return below && ! below.behind && below.height + over > y ? below.height + over : - Infinity;

	}

	// The meshes that reach over or under the way from `before` to the camera: a few of the town's.
	const middle = new THREE.Vector3(), center = new THREE.Vector3();
	function meshesOnTheWay() {

		middle.lerpVectors( before, camera.position, 0.5 );
		const reach = before.distanceTo( camera.position ) / 2 + margin().aside;
		return meshes().filter( mesh => {

			if ( ! mesh.geometry.boundingSphere ) mesh.geometry.computeBoundingSphere();
			const { center: at, radius } = mesh.geometry.boundingSphere!;
			center.copy( at ).applyMatrix4( mesh.matrixWorld );
			return Math.hypot( center.x - middle.x, center.z - middle.z ) <= radius + reach;

		} );

	}

	// The same along the way from `before` to the camera, and around the camera.
	function heightNeededOnTheWay( near: THREE.Mesh[] ) {

		const { over, aside } = margin();
		const { x, y, z } = camera.position;
		let needed = - Infinity;
		const looks = Math.min( MOST_LOOKS, Math.ceil( before.distanceTo( camera.position ) / STRIDE ) );
		for ( let i = 1; i < looks; i ++ ) {

			const k = i / looks;
			needed = Math.max( needed, heightNeeded(
				before.x + ( x - before.x ) * k, before.y + ( y - before.y ) * k, before.z + ( z - before.z ) * k, over, near,
			) );

		}

		for ( const [ dx, dz ] of [ [ 0, 0 ], [ aside, 0 ], [ - aside, 0 ], [ 0, aside ], [ 0, - aside ] ] ) {

			needed = Math.max( needed, heightNeeded( x + dx, y, z + dz, over, near ) );

		}

		return needed;

	}

	// The point looked at went up with the camera: back down to the street, along the same line. The
	// speed of moving and closing in goes with its distance: left near, the view crawled on from
	// the roof.
	const ahead = new THREE.Vector3();
	function lookAtTheStreet() {

		const { position } = camera;
		camera.getWorldDirection( ahead );
		let distance = ahead.y < 0 ? - position.y / ahead.y : Infinity;
		for ( const axis of [ 'x', 'z' ] as const ) {

			if ( ahead[ axis ] === 0 ) continue;
			const edge = ( ahead[ axis ] > 0 ? bounds.max : bounds.min )[ axis ];
			distance = Math.min( distance, ( edge - position[ axis ] ) / ahead[ axis ] );

		}

		distance = THREE.MathUtils.clamp( distance, controls.minDistance, controls.maxDistance );
		controls.target.copy( position ).addScaledVector( ahead, distance );

	}

	// Moves the camera and the point looked at together: the view keeps its direction.
	const shift = new THREE.Vector3();
	function putAt( to: THREE.Vector3 ) {

		controls.target.add( shift.subVectors( to, camera.position ) );
		camera.position.copy( to );

	}

	function endClimb() {

		if ( climbing ) lookAtTheStreet();
		climbing = false;

	}

	// Call each frame the view is from above, after everything that moves it.
	function update( dt: number ) {

		const { position } = camera;
		if ( ! known || before.distanceTo( position ) > JUMP ) {

			before.copy( position );
			known = true;
			climbing = false;
			carry = 0;

		}

		move.subVectors( position, before );
		const moved = move.length() > STILL;
		if ( moved ) carry = 0; // the user's own way from here
		if ( carry > 0 ) {

			const step = Math.min( carry, CARRY_SPEED * dt );
			carry -= step;
			putAt( to.copy( position ).addScaledVector( heading, step ) );

		} else if ( ! moved && ! climbing ) return; // at rest, nothing to look up

		let needed = heightNeededOnTheWay( meshesOnTheWay() );
		// Let go on the way up, the climb goes on to the top; moved off the wall, it ends there.
		if ( climbing && ! moved ) needed = top;
		if ( needed - before.y <= STEP_UP || position.y >= needed ) {

			position.y = Math.max( position.y, needed );
			if ( climbing && ! moved ) carry = CARRY;
			endClimb();
			before.copy( position );
			return;

		}

		// Held where it was, and up.
		climbing = true;
		top = needed;
		if ( moved && Math.hypot( move.x, move.z ) > STILL ) heading.copy( move ).setY( 0 ).normalize();
		to.copy( before ).y = Math.min( needed, before.y + Math.max( LEAST_CLIMB, ( needed - before.y ) * CLIMB_EASE ) * dt );
		putAt( to );
		before.copy( to );

	}

	// The view has been put somewhere, or taken by the street, VR or a glide: start afresh from
	// where it is next.
	function reset() {

		known = false;
		climbing = false;
		carry = 0;

	}

	return { update, reset };

}
