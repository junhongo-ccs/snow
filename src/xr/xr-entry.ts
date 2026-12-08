import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { Scheduler } from '3d-tiles-renderer/core';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// The way into VR for Gate G1: enter on a Quest, stand at the site's start point, look around,
// leave. Moving about (sticks, snap turns) is M08's, to come.
//
// The headset pose is applied to `camera` relative to `rig`, so placing the user means moving the
// rig. Two things from naisui-3d that must stay (its CLAUDE.md):
// - The tile renderer runs its queues on the window's animation frames, which stop in VR. Tell it
//   about the session (Scheduler.setXRSession) on entering, and null on leaving, or no tile loads
//   in VR.
// - The XR camera has no parent; the loop puts it in the world through the rig (main.ts).

export type Pose = { position: THREE.Vector3, yaw: number }; // feet in scene meters; yaw 0 = north

export function initXREntry( { renderer, camera, rig, controls, startPose, onSupported, offer = true }: {
	renderer: THREE.WebGLRenderer,
	camera: THREE.PerspectiveCamera,
	rig: THREE.Group,
	controls: OrbitControls,
	startPose: () => Pose,
	onSupported: () => void, // a headset's browser: VR can be entered here
	// false: no way into VR, even where the browser says it can (a phone: Android's Chrome says yes,
	// but held in the hand there is nothing to see it with, 2026-12-08).
	offer?: boolean,
} ) {

	// Only shown where VR can be entered: elsewhere it would just say "VR NOT SUPPORTED".
	const button = VRButton.createButton( renderer ) as HTMLButtonElement;
	if ( offer ) navigator.xr?.isSessionSupported( 'immersive-vr' ).then( ok => {

		if ( ! ok ) return;
		document.body.appendChild( button );
		onSupported();

	} ).catch( () => {} );

	const saved = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };

	renderer.xr.addEventListener( 'sessionstart', () => {

		Scheduler.setXRSession( renderer.xr.getSession()! );
		saved.position.copy( camera.position );
		saved.quaternion.copy( camera.quaternion );
		// The start point's height comes from its known elevation, not a raycast: right after
		// entering, only coarse tiles are in near it, and their surface can be meters off.
		const pose = startPose();
		rig.position.copy( pose.position );
		rig.rotation.set( 0, pose.yaw, 0 );

	} );

	renderer.xr.addEventListener( 'sessionend', () => {

		Scheduler.setXRSession( null as unknown as XRSession ); // back to the window's frames
		rig.position.set( 0, 0, 0 );
		rig.rotation.set( 0, 0, 0 );
		camera.position.copy( saved.position );
		camera.quaternion.copy( saved.quaternion );
		controls.update();

	} );

}
