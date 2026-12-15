import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Part of M07 CameraExperience: moving over the town from above with the keys, on a PC. From
// naisui-3d (main.ts, panView; its PLATEAU version's): W / ↑ forward, S / ↓ back, A / ← and D / →
// to the side, level, the height kept. Forward is the way the view faces. The speed goes with how
// far away the view is, so it feels the same near or far; held, it speeds up to 4× in 3 s (Shift:
// at once). It eases into motion, and let go it glides on to a stop.
//
// Without it the view above could only turn round the crossing and close in on the ground (the
// user, 2026-12-09: "水平に進めない").

// Of the view's distance per second, at first. naisui-3d's 0.4 is for a city's width; over Shibuya's
// crossing it crossed the town in 2 s.
const PAN_SPEED = 0.15;
const LEAST_DISTANCE = 20; // m: nearer (in front of Santa, 降参), as fast as from here, not a crawl
const MOVE_RAMP = 3; // s held to reach full speed
const PAN_EASE_IN = 0.25; // s: how soon it takes up the speed
const PAN_GLIDE = 0.5; // s: how slowly it comes to rest

const KEY_DIRS: Record<string, [ number, number ]> = {
	KeyW: [ 0, 1 ], ArrowUp: [ 0, 1 ], KeyS: [ 0, - 1 ], ArrowDown: [ 0, - 1 ],
	KeyA: [ - 1, 0 ], ArrowLeft: [ - 1, 0 ], KeyD: [ 1, 0 ], ArrowRight: [ 1, 0 ],
};

export function createAboveKeys( { camera, controls, bounds, taking }: {
	camera: THREE.PerspectiveCamera,
	controls: OrbitControls,
	bounds: THREE.Box3, // where the point looked at may go
	taking: () => boolean, // the view from above has the keys now (not on the street, not in VR)
} ) {

	const keys = new Set<string>();
	let shift = false;
	let movingFor = 0;
	const velocity = new THREE.Vector3(); // m/s
	const forward = new THREE.Vector3(), right = new THREE.Vector3(), wanted = new THREE.Vector3();
	const step = new THREE.Vector3(), target = new THREE.Vector3();

	window.addEventListener( 'keydown', e => {

		shift = e.shiftKey;
		// Not while typing in a field or moving the slider, nor with a shortcut.
		const t = e.target instanceof Element ? e.target : null;
		if ( ! KEY_DIRS[ e.code ] || ! taking() || t?.closest( 'input, select, textarea' ) || e.ctrlKey || e.metaKey || e.altKey ) return;
		keys.add( e.code );
		e.preventDefault(); // the arrows would scroll the menu

	} );
	window.addEventListener( 'keyup', e => {

		shift = e.shiftKey;
		keys.delete( e.code );

	} );
	window.addEventListener( 'blur', () => keys.clear() );

	function update( dt: number ) {

		let x = 0, y = 0;
		for ( const key of keys ) {

			x += KEY_DIRS[ key ][ 0 ];
			y += KEY_DIRS[ key ][ 1 ];

		}

		const moving = x !== 0 || y !== 0;
		movingFor = moving ? movingFor + dt : 0;
		if ( ! moving && velocity.lengthSq() === 0 ) return;
		const boost = shift ? 1 : Math.min( movingFor / MOVE_RAMP, 1 );
		// Forward on the ground: where the view looks, or, looking straight down, the screen's top.
		forward.subVectors( controls.target, camera.position ).setY( 0 );
		if ( forward.lengthSq() < 1e-6 ) forward.set( 0, 1, 0 ).applyQuaternion( camera.quaternion ).setY( 0 );
		forward.normalize();
		right.crossVectors( forward, camera.up ).normalize();
		const speed = Math.max( LEAST_DISTANCE, camera.position.distanceTo( controls.target ) ) * PAN_SPEED * ( 1 + 3 * boost );
		if ( moving ) wanted.copy( forward ).multiplyScalar( y ).addScaledVector( right, x ).normalize().multiplyScalar( speed );
		else wanted.set( 0, 0, 0 );
		velocity.lerp( wanted, 1 - Math.exp( - dt / ( moving ? PAN_EASE_IN : PAN_GLIDE ) ) );
		if ( ! moving && velocity.lengthSq() < 0.01 ) velocity.set( 0, 0, 0 );

		step.copy( velocity ).multiplyScalar( dt );
		target.copy( controls.target ).add( step ).clamp( bounds.min, bounds.max );
		step.subVectors( target, controls.target );
		controls.target.add( step );
		camera.position.add( step );

	}

	// Stop at once (leaving the view from above: to the street, to Santa).
	function stop() {

		keys.clear();
		velocity.set( 0, 0, 0 );
		movingFor = 0;

	}

	return { update, stop };

}
