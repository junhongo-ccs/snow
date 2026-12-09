import * as THREE from 'three';
import { MAX_DEPTH_CM, type ScenarioStore } from '../domain/snow/scenario-store';

// The snow in VR (M02 on the Quest): hold A on the right controller to deepen it, B to make it
// shallower; X on the left starts and stops the falling snow, which falls harder the deeper the
// snow (M05, scenario-store.ts); Y switches the virtual clearance of the roads on and off (M06).
// So the four face buttons are all the snow's (the user, 2026-12-09: the clearance was on the
// right grip, and Y took the user back to the start, pressed by mistake for a snow button). The
// depth shows on the panel on the left hand (xr-hand-panel.ts), with its presets; the fall and the
// clearance are seen in the scene. The feet ride on the snow as it changes (M10).

const RATE_CM = 100; // cm/s while A or B is held: 0 → 300 cm in 3 s

export function createXRSnowControl( { renderer, store }: {
	renderer: THREE.WebGLRenderer,
	store: ScenarioStore,
} ) {

	// While A or B is held, the depth moves by fractions of a centimeter a frame: keep the exact
	// value here, and give the store whole centimeters.
	let held: number | null = null;
	let xWasDown = false;
	let yWasDown = false;

	function update( dt: number ) {

		const session = renderer.xr.getSession();
		if ( ! session ) return;
		let direction = 0;
		for ( const src of session.inputSources ) {

			if ( ! src.gamepad ) continue;
			// xr-standard: buttons[4] / [5] are A / B on the right controller, X / Y on the left.
			if ( src.handedness === 'right' ) {

				if ( src.gamepad.buttons[ 4 ]?.pressed ) direction += 1;
				if ( src.gamepad.buttons[ 5 ]?.pressed ) direction -= 1;

			}

			if ( src.handedness === 'left' ) {

				const xDown = !! src.gamepad.buttons[ 4 ]?.pressed;
				if ( xDown && ! xWasDown ) store.set( { snowing: ! store.get().snowing } );
				xWasDown = xDown;
				const yDown = !! src.gamepad.buttons[ 5 ]?.pressed;
				if ( yDown && ! yWasDown ) store.set( { clearance: ! store.get().clearance } );
				yWasDown = yDown;

			}

		}

		if ( direction === 0 ) {

			held = null;

		} else {

			held ??= store.get().snowDepthCm;
			held = THREE.MathUtils.clamp( held + direction * RATE_CM * dt, 0, MAX_DEPTH_CM );
			store.set( { snowDepthCm: held } );

		}

	}

	return { update };

}
