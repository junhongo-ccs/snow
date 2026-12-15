import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Part of M07 CameraExperience: gliding the view from above to a given place and point looked at,
// then handing it back to the orbit controls there (降参（サンタの場所へ）, main.ts). Eased as
// street-view.ts glides down to the street and back up.

const GLIDE_TIME = 1.5; // s

export function createOrbitGlide( { camera, controls }: {
	camera: THREE.PerspectiveCamera,
	controls: OrbitControls,
} ) {

	let glide: {
		fromPosition: THREE.Vector3, fromTarget: THREE.Vector3,
		toPosition: THREE.Vector3, toTarget: THREE.Vector3, t: number,
	} | null = null;
	const target = new THREE.Vector3();

	// From where the view is now: the camera, and the point it looks at (the orbit's, or ahead of
	// the camera when coming from the street).
	function to( position: THREE.Vector3, lookAt: THREE.Vector3 ) {

		const ahead = new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( camera.quaternion );
		const fromTarget = camera.position.clone().addScaledVector( ahead, position.distanceTo( lookAt ) );
		glide = {
			fromPosition: camera.position.clone(), fromTarget,
			toPosition: position.clone(), toTarget: lookAt.clone(), t: 0,
		};
		controls.enabled = false;

	}

	// Broken off, the view left where it is for the caller to set.
	function stop() {

		glide = null;

	}

	function update( dt: number ) {

		if ( ! glide ) return;
		glide.t = Math.min( 1, glide.t + dt / GLIDE_TIME );
		const k = glide.t * glide.t * ( 3 - 2 * glide.t );
		camera.position.lerpVectors( glide.fromPosition, glide.toPosition, k );
		target.lerpVectors( glide.fromTarget, glide.toTarget, k );
		camera.lookAt( target );
		if ( glide.t < 1 ) return;
		controls.target.copy( glide.toTarget );
		controls.enabled = true;
		controls.update();
		glide = null;

	}

	return { to, stop, update, get gliding() { return glide !== null; } };

}
