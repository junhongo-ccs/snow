import * as THREE from 'three';
import type { Footing, SnowGrounding } from '../domain/snow/snow-grounding';
import type { Pose } from './xr-entry';

// M08: moving about in VR with a Quest's controllers. From naisui-3d (vr.ts, step), without its
// flood, pins, city list and hand map. The headset pose is applied to `camera` relative to `rig`,
// so moving and turning move the rig.
//
//   left stick     walk the way the head faces (level)
//   right stick    left / right: a 45° turn per push (spec F03: no smooth turning, which sickens);
//                  up / down: rise and sink
//   left trigger   4× speed while held (the right one is kept for pointing, 2026-12-09)
//
// The face buttons are all the snow's (xr-snow-control.ts): Y, which took the user back to where
// VR started, was pressed by mistake for a snow button beside X (the user, 2026-12-09). Going to
// the street, above, or to Santa is on the panel on the left hand (xr-hand-panel.ts, `arrive`).
//
// The feet stay on the floor M10 gives: the snow, or a roof. Standing on it, the user goes up and
// down with it as the snow deepens or melts; risen into the air (right stick), the user stays
// there until sinking back to it. Movement stops at the bounds, so the user can't drift off the
// town. When the scenario moves the floor at once (the clearance switched on or off), a standing
// user goes with it (`settle`): pressing the button is asking to move.

const WALK_SPEED = 5; // m/s at street level. naisui-3d's 15 crosses a city; this walks a crossing.
const BOOST = 4;
const DEAD_ZONE = 0.15;
const MEASURE_INTERVAL = 0.2; // s between raycasts of the ground and roofs under the user
const ON_FLOOR = 0.05; // m: this close to the floor counts as standing on it
const STEP_DOWN = 0.5; // m: a standing user follows the floor down by up to this at once

export function createXRLocomotion( { renderer, camera, rig, grounding, bounds, startPose }: {
	renderer: THREE.WebGLRenderer,
	camera: THREE.PerspectiveCamera,
	rig: THREE.Group,
	grounding: SnowGrounding,
	bounds: THREE.Box3, // where the rig may go
	startPose: () => Pose,
} ) {

	const forward = new THREE.Vector3();
	const right = new THREE.Vector3();
	const head = new THREE.Vector3();
	let turnLatched = false;
	let footing: Footing | null = null;
	let sinceMeasure = Infinity;
	let standing = true;
	let settling = false; // stand on the next floor measured, however far it is

	// Puts the user at a pose: the head over its position and facing its yaw, wherever the user
	// stands and looks in the room (the rig is the room). The feet at its height: on a floor, or in
	// the air (left there, as the first measure finds the floor far below: 上空へ, 降参).
	const local = new THREE.Vector3();
	const look = new THREE.Vector3();
	// (On entering, `camera` still has the page's view, not the head's: the rig alone, then.)
	function arrive( pose: Pose, fromHead = true ) {

		let yaw = pose.yaw;
		local.set( 0, 0, 0 );
		if ( fromHead ) {

			look.set( 0, 0, - 1 ).applyQuaternion( camera.quaternion );
			yaw -= Math.atan2( - look.x, - look.z );
			local.set( camera.position.x, 0, camera.position.z ).applyAxisAngle( rig.up, yaw );

		}

		rig.position.copy( pose.position ).sub( local );
		rig.rotation.set( 0, yaw, 0 );
		footing = null;
		sinceMeasure = Infinity;
		standing = true;
		settling = false;

	}

	// The floor has moved under a standing user, by the scenario: measure again and stand on it.
	function settle() {

		if ( ! standing ) return;
		footing = null;
		sinceMeasure = Infinity;
		settling = true;

	}

	renderer.xr.addEventListener( 'sessionstart', () => arrive( startPose(), false ) );

	function update( dt: number ) {

		const session = renderer.xr.getSession();
		if ( ! session ) return;

		let move = [ 0, 0 ], turn = 0, lift = 0, boost = false;
		for ( const src of session.inputSources ) {

			const gp = src.gamepad;
			if ( ! gp ) continue;
			// xr-standard: the thumbstick is axes 2 and 3 (0 and 1 on some controllers).
			const ax = gp.axes.length >= 4 ? [ gp.axes[ 2 ], gp.axes[ 3 ] ] : [ gp.axes[ 0 ] ?? 0, gp.axes[ 1 ] ?? 0 ];
			const dz = ( v: number ) => ( Math.abs( v ) < DEAD_ZONE ? 0 : v );
			if ( src.handedness === 'left' ) {

				move = [ dz( ax[ 0 ] ), dz( ax[ 1 ] ) ];
				// xr-standard: buttons[0] is the trigger.
				if ( gp.buttons[ 0 ]?.pressed ) boost = true;

			}

			if ( src.handedness === 'right' ) {

				turn = ax[ 0 ];
				lift = - dz( ax[ 1 ] );

			}

		}

		// The floor under the user: measured a few times a second, with the snow's depth now.
		sinceMeasure += dt;
		if ( sinceMeasure >= MEASURE_INTERVAL ) {

			sinceMeasure = 0;
			footing = grounding.measure( rig.position.x, rig.position.y, rig.position.z );

		}

		const floor = footing ? grounding.floor( footing ) : - Infinity;
		const height = Number.isFinite( floor ) ? Math.max( rig.position.y - floor, 0 ) : 0;
		// Faster high up, so crossing the town from the air isn't a crawl.
		const speed = Math.max( WALK_SPEED, height ) * ( boost ? BOOST : 1 ) * dt;

		// The head's facing, level. `camera`, not renderer.xr.getCamera(): that one has no parent,
		// so its world direction is relative to the rig (naisui-3d's CLAUDE.md).
		camera.getWorldDirection( forward );
		forward.y = 0;
		forward.normalize();
		right.crossVectors( forward, rig.up ).normalize();
		rig.position.addScaledVector( forward, - move[ 1 ] * speed );
		rig.position.addScaledVector( right, move[ 0 ] * speed );
		rig.position.y += lift * speed;
		bounds.clampPoint( rig.position, rig.position );

		if ( Number.isFinite( floor ) && settling ) {

			rig.position.y = floor;
			settling = false;

		}

		if ( Number.isFinite( floor ) ) {

			// Never below the floor: sinking stops at it, walking into rising snow climbs it.
			// Standing on it, follow it down a little at a time too (the snow melting, a gentle
			// slope), but not over an edge: stepping off a roof leaves the user in the air, as in
			// naisui-3d, rather than dropping meters at once.
			if ( lift > 0 || ( standing && rig.position.y - floor > STEP_DOWN ) ) standing = false;
			if ( rig.position.y <= floor + ON_FLOOR ) standing = true;
			if ( standing ) rig.position.y = floor;
			else rig.position.y = Math.max( rig.position.y, floor );

		}

		// The right stick pushed left or right: one 45° turn each push (let it come back to the
		// middle for the next). Around the head, not the rig's origin, so the view doesn't slide.
		if ( Math.abs( turn ) > 0.7 && ! turnLatched ) {

			camera.getWorldPosition( head );
			const angle = - Math.sign( turn ) * Math.PI / 4;
			rig.position.sub( head ).applyAxisAngle( rig.up, angle ).add( head );
			rig.rotateY( angle );
			turnLatched = true;

		} else if ( Math.abs( turn ) < 0.3 ) {

			turnLatched = false;

		}

	}

	return { update, settle, arrive };

}
