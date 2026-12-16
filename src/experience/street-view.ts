import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Footing, SnowGrounding } from '../domain/snow/snow-grounding';
import type { Stick } from './touch-stick';
import type { Walls } from './walls';

// Part of M07 CameraExperience: looking around from the street on a PC or a phone. From naisui-3d
// (street.ts), without the phone's orientation sensor.
//
// 地上へ and 上空へ are an elevator (the user, 2026-12-09): straight down from where the user is in
// the air, and straight back up, facing the same way, so going up and down near Santa doesn't move
// the user away from him. Down on whatever is below, a roof too: the point is not the ground, and
// a roof is a place to look down from. (They came down on the spot the view was centered on, and
// rose 250 m back from it: each trip moved the user.) On the street a drag turns and tilts the
// view; W A S D or the arrow keys walk the way it faces (Shift to hurry), and on a phone the stick
// (touch-stick.ts); a click or tap on the ground walks there.
//
// The feet stand on the snow, or a roof under it (M10): the floor is measured a few times a second
// and the snow's depth added every frame, so the view rises and falls with the snow. However the
// user walks, the buildings' walls stop them (walls.ts).

const EYE_HEIGHT = 1.6; // m
const WALK_SPEED = 4; // m/s; Shift: 4×
const HURRY = 4;
const WALK_TIME = 0.6; // s to glide to a clicked point
const DRAG_TURN = 0.005; // rad per px
const TAP_SLOP = { mouse: 6, touch: 12 }; // px a click or tap may move and still walk there
const MEASURE_INTERVAL = 0.2; // s between measuring the floor under the feet, standing
// m walked after which it is measured again sooner: hurrying off a roof over a lower one, the feet
// sank toward the street seen between them, into the lower building.
const MEASURE_DISTANCE = 0.25;
const GLIDE_TIME = 1.2; // s to come down, and to go up
const RISE = 60; // m over the feet, for 上空へ (as in VR, main.ts VR_RISE)
const RISE_PITCH = 45 * Math.PI / 180; // looking down ahead, up there

const KEYS: Record<string, [ number, number ]> = {
	KeyW: [ 0, 1 ], ArrowUp: [ 0, 1 ], KeyS: [ 0, - 1 ], ArrowDown: [ 0, - 1 ],
	KeyA: [ - 1, 0 ], ArrowLeft: [ - 1, 0 ], KeyD: [ 1, 0 ], ArrowRight: [ 1, 0 ],
};

type Glide = { fromPosition: THREE.Vector3, fromQuaternion: THREE.Quaternion, toPosition: THREE.Vector3, toQuaternion: THREE.Quaternion, t: number, done?: () => void };

export function createStreetView( { camera, controls, canvas, grounding, walls, bounds, groundAtRay, stick, ignoreClick }: {
	camera: THREE.PerspectiveCamera,
	controls: OrbitControls,
	canvas: HTMLElement,
	grounding: SnowGrounding,
	walls: Walls,
	bounds: THREE.Box3,
	groundAtRay: ( ray: THREE.Raycaster ) => THREE.Vector3 | null, // where a click lands
	stick?: Stick, // a phone's stick, read each frame
	ignoreClick?: ( e: PointerEvent ) => boolean, // a click taken by something else (Santa): no walk
} ) {

	let active = false;
	let enabled = true; // false while the first tiles load: the view stays put
	const feet = new THREE.Vector3();
	let yaw = 0, pitch = 0; // turned left from north; up from level
	let footing: Footing | null = null;
	let sinceMeasure = Infinity;
	const measuredAt = new THREE.Vector2();
	let walk: { from: THREE.Vector3, to: THREE.Vector3, t: number } | null = null;
	let glide: Glide | null = null;
	const keys = new Set<string>();
	let hurry = false;

	const euler = new THREE.Euler( 0, 0, 0, 'YXZ' );
	const facing = () => new THREE.Quaternion().setFromEuler( euler.set( pitch, yaw, 0, 'YXZ' ) );

	function floorHere() {

		if ( ! footing ) return null;
		const floor = grounding.floor( footing );
		return Number.isFinite( floor ) ? floor : null;

	}

	// 地上へ: straight down from where the user is, onto the snow or a roof, facing the way the view
	// faced, level.
	function enter() {

		if ( active ) return;
		const { x, z } = camera.position;
		feet.set( x, controls.target.y, z );
		footing = grounding.measure( x, 5000, z );
		feet.y = floorHere() ?? feet.y;
		// The way it faced on the ground: where it looked, or, looking straight down, the screen's top.
		const toward = camera.getWorldDirection( new THREE.Vector3() ).setY( 0 );
		if ( toward.lengthSq() < 1e-6 ) toward.set( 0, 1, 0 ).applyQuaternion( camera.quaternion );
		yaw = Math.atan2( - toward.x, - toward.z );
		pitch = 0;
		sinceMeasure = 0;
		walk = null;
		controls.enabled = false;
		active = true;
		glide = {
			fromPosition: camera.position.clone(), fromQuaternion: camera.quaternion.clone(),
			toPosition: feet.clone().setY( feet.y + EYE_HEIGHT ), toQuaternion: facing(), t: 0,
		};

	}

	// 上空へ: straight up over the feet, facing the same way and looking down ahead, and hand the view
	// to the orbit controls, which turn it round the point looked at.
	function leave() {

		if ( ! active || glide ) return;
		const forward = new THREE.Vector3( - Math.sin( yaw ), 0, - Math.cos( yaw ) );
		const toPosition = feet.clone().setY( feet.y + RISE );
		const spot = feet.clone().addScaledVector( forward, RISE / Math.tan( RISE_PITCH ) );
		const toQuaternion = new THREE.Quaternion().setFromRotationMatrix(
			new THREE.Matrix4().lookAt( toPosition, spot, camera.up ),
		);
		walk = null;
		glide = {
			fromPosition: camera.position.clone(), fromQuaternion: camera.quaternion.clone(),
			toPosition, toQuaternion, t: 0,
			done: () => {

				active = false;
				controls.target.copy( spot );
				controls.enabled = true;
				controls.update();

			},
		};

	}

	// Off the street at once, the camera left where it is, for orbit-glide.ts to take it from there
	// (to Santa, main.ts).
	function quit() {

		active = false;
		glide = null;
		walk = null;

	}

	// Stand at a given spot and facing at once (opening a link to a street view, spec F06).
	function standAt( x: number, z: number, yawDeg: number, pitchDeg: number ) {

		feet.set( x, 0, z );
		footing = grounding.measure( x, 5000, z );
		feet.y = floorHere() ?? 0;
		yaw = yawDeg * Math.PI / 180;
		pitch = pitchDeg * Math.PI / 180;
		controls.enabled = false;
		controls.target.set( x, feet.y, z );
		active = true;
		glide = null;

	}

	function update( dt: number ) {

		if ( ! active ) return;

		if ( glide ) {

			glide.t = Math.min( 1, glide.t + dt / GLIDE_TIME );
			const k = glide.t * glide.t * ( 3 - 2 * glide.t );
			camera.position.lerpVectors( glide.fromPosition, glide.toPosition, k );
			camera.quaternion.slerpQuaternions( glide.fromQuaternion, glide.toQuaternion, k );
			if ( glide.t === 1 ) {

				const done = glide.done;
				glide = null;
				done?.();

			}

			return;

		}

		// Walking with the keys or the stick: forward is the way the view faces, level.
		let mx = 0, my = 0;
		for ( const key of keys ) {

			mx += KEYS[ key ][ 0 ];
			my += KEYS[ key ][ 1 ];

		}

		if ( enabled && stick && ( stick.x || stick.y ) ) ( { x: mx, y: my } = stick );

		if ( mx || my ) {

			walk = null;
			const forward = new THREE.Vector3( - Math.sin( yaw ), 0, - Math.cos( yaw ) );
			const right = new THREE.Vector3( Math.cos( yaw ), 0, - Math.sin( yaw ) );
			const step = forward.multiplyScalar( my ).addScaledVector( right, mx ).normalize()
				.multiplyScalar( WALK_SPEED * ( hurry ? HURRY : 1 ) * dt );
			walls.move( feet, step.x, step.z );
			feet.clamp( bounds.min, bounds.max );

		}

		if ( walk ) {

			const eased = ( t: number ) => t * t * ( 3 - 2 * t );
			const before = eased( walk.t );
			walk.t = Math.min( 1, walk.t + dt / WALK_TIME );
			const share = eased( walk.t ) - before;
			walls.move( feet, ( walk.to.x - walk.from.x ) * share, ( walk.to.z - walk.from.z ) * share );
			if ( walk.t === 1 ) walk = null;

		}

		// Stand on the snow (or a roof's): measured a few times a second, the depth added each frame.
		sinceMeasure += dt;
		if ( sinceMeasure >= MEASURE_INTERVAL || Math.hypot( feet.x - measuredAt.x, feet.z - measuredAt.y ) >= MEASURE_DISTANCE ) {

			sinceMeasure = 0;
			measuredAt.set( feet.x, feet.z );
			footing = grounding.measure( feet.x, feet.y, feet.z );

		}

		const floor = floorHere();
		if ( floor !== null ) feet.y += ( floor - feet.y ) * ( 1 - Math.exp( - dt * 10 ) );

		camera.position.copy( feet ).setY( feet.y + EYE_HEIGHT );
		camera.quaternion.copy( facing() );
		controls.target.copy( feet ); // where "上から見る" will rise over, and what the URL keeps

	}

	// Walk to a clicked point on the ground or a roof.
	const raycaster = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	function walkToClick( e: PointerEvent ) {

		pointer.set( ( e.clientX / canvas.clientWidth ) * 2 - 1, - ( e.clientY / canvas.clientHeight ) * 2 + 1 );
		raycaster.setFromCamera( pointer, camera );
		const point = groundAtRay( raycaster );
		if ( ! point ) return;
		const to = point.clamp( bounds.min, bounds.max );
		walk = { from: feet.clone(), to, t: 0 };

	}

	// A drag turns and tilts the view (the scene follows the mouse); a click walks.
	let drag: { id: number, x: number, y: number, moved: number } | null = null;
	canvas.addEventListener( 'pointerdown', e => {

		if ( active && ! drag ) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };

	} );
	canvas.addEventListener( 'pointermove', e => {

		if ( ! active || ! enabled || e.pointerId !== drag?.id || glide ) return;
		const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
		drag.x = e.clientX;
		drag.y = e.clientY;
		drag.moved += Math.abs( dx ) + Math.abs( dy );
		yaw += dx * DRAG_TURN;
		pitch = THREE.MathUtils.clamp( pitch + dy * DRAG_TURN, - 1.4, 1.4 );

	} );
	canvas.addEventListener( 'pointerup', e => {

		if ( e.pointerId !== drag?.id ) return;
		const click = drag.moved < ( e.pointerType === 'mouse' ? TAP_SLOP.mouse : TAP_SLOP.touch );
		drag = null;
		if ( active && enabled && click && ! glide && ! ignoreClick?.( e ) ) walkToClick( e );

	} );
	canvas.addEventListener( 'pointercancel', () => ( drag = null ) );

	// Keys, only on the street, and not while typing in a field.
	window.addEventListener( 'keydown', e => {

		hurry = e.shiftKey;
		const t = e.target instanceof Element ? e.target : null;
		if ( ! active || ! enabled || ! KEYS[ e.code ] || t?.closest( 'input, select, textarea' ) || e.ctrlKey || e.metaKey || e.altKey ) return;
		keys.add( e.code );
		e.preventDefault(); // the arrows would scroll or move the slider

	} );
	window.addEventListener( 'keyup', e => {

		hurry = e.shiftKey;
		keys.delete( e.code );

	} );
	window.addEventListener( 'blur', () => keys.clear() );

	return {
		enter,
		leave,
		quit,
		standAt,
		update,
		// Take input or not (not while the first tiles load).
		setEnabled( on: boolean ) {

			enabled = on;
			if ( ! on ) keys.clear();

		},
		get active() { return active; },
		// Where the view is going: on the street, or above it. Rising back, it is 'above' at once,
		// though `active` stays true until the rise ends.
		get heading(): 'street' | 'above' { return ! active || glide?.done ? 'above' : 'street'; },
		get gliding() { return glide !== null; },
		get facing() { return { yaw: yaw * 180 / Math.PI, pitch: pitch * 180 / Math.PI }; },
		get feet() { return feet.clone(); },
	};

}

export type StreetView = ReturnType<typeof createStreetView>;
