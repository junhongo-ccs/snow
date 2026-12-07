import * as THREE from 'three';
import { MAX_DEPTH_CM, type ScenarioStore } from '../domain/snow/scenario-store';

// The snow's depth in VR (M02 on the Quest): hold A on the right controller to deepen it, B to
// make it shallower; a card over the left hand says the depth, and that it is a scenario
// (spec F06: always on screen; the PC's panel isn't seen in VR). The feet ride on the snow as it
// changes (M10).

const RATE_CM = 100; // cm/s while A or B is held: 0 → 300 cm in 3 s

// The card's text, from naisui-3d's type scale (its CLAUDE.md, 文字の大きさ): on the left hand,
// about 0.4 m from the eyes, "label" text is 1.2° of view.
const DEG = Math.PI / 180;
const HAND_DISTANCE = 0.4; // m
const FONT_PX = 40; // canvas px of the text
const PX_PER_M = FONT_PX / ( HAND_DISTANCE * Math.tan( 1.2 * DEG ) );
const CARD_PX = { width: 640, height: 128 };

export function createXRSnowControl( { renderer, rig, store, currentDepthCm }: {
	renderer: THREE.WebGLRenderer,
	rig: THREE.Group,
	store: ScenarioStore,
	currentDepthCm: () => number, // the snow's depth now, as it moves toward the store's
} ) {

	// The card.
	const canvas = document.createElement( 'canvas' );
	canvas.width = CARD_PX.width;
	canvas.height = CARD_PX.height;
	const ctx = canvas.getContext( '2d' )!;
	const texture = new THREE.CanvasTexture( canvas );
	texture.colorSpace = THREE.SRGBColorSpace;
	const card = new THREE.Mesh(
		new THREE.PlaneGeometry( CARD_PX.width / PX_PER_M, CARD_PX.height / PX_PER_M ),
		new THREE.MeshBasicMaterial( { map: texture, transparent: true, depthTest: false } ),
	);
	card.renderOrder = 100; // over the scene, so snow or a wall never hides it
	// Above the left controller, tilted back toward the face.
	card.position.set( 0, 0.07, - 0.02 );
	card.rotation.x = - 50 * DEG;
	card.visible = false;

	let shownCm = - 1;
	function draw( cm: number ) {

		if ( cm === shownCm ) return;
		shownCm = cm;
		ctx.clearRect( 0, 0, canvas.width, canvas.height );
		ctx.fillStyle = 'rgba(22, 28, 36, 0.85)';
		ctx.beginPath();
		ctx.roundRect( 0, 0, canvas.width, canvas.height, 20 );
		ctx.fill();
		ctx.fillStyle = '#e8edf2';
		ctx.textBaseline = 'middle';
		ctx.font = `bold ${ FONT_PX }px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
		ctx.fillText( `仮想シナリオ：積雪 ${ cm } cm`, 24, 40 );
		ctx.font = `${ FONT_PX }px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
		ctx.fillStyle = '#a3afbc';
		ctx.fillText( 'A 押し続け: 増やす　B: 減らす', 24, 92 );
		texture.needsUpdate = true;

	}

	// The controllers' grip spaces, as children of the rig so they move with it. The card goes on
	// whichever is the left hand.
	for ( let i = 0; i < 2; i ++ ) {

		const grip = renderer.xr.getControllerGrip( i );
		rig.add( grip );
		grip.addEventListener( 'connected', ( e: { data?: XRInputSource } ) => {

			if ( e.data?.handedness !== 'left' ) return;
			grip.add( card );
			card.visible = true;

		} );
		grip.addEventListener( 'disconnected', () => {

			if ( card.parent !== grip ) return;
			grip.remove( card );
			card.visible = false;

		} );

	}

	// While A or B is held, the depth moves by fractions of a centimeter a frame: keep the exact
	// value here, and give the store whole centimeters.
	let held: number | null = null;

	function update( dt: number ) {

		const session = renderer.xr.getSession();
		if ( ! session ) return;
		let direction = 0;
		for ( const src of session.inputSources ) {

			// xr-standard: buttons[4] / [5] are A / B on the right controller.
			if ( src.handedness !== 'right' || ! src.gamepad ) continue;
			if ( src.gamepad.buttons[ 4 ]?.pressed ) direction += 1;
			if ( src.gamepad.buttons[ 5 ]?.pressed ) direction -= 1;

		}

		if ( direction === 0 ) {

			held = null;

		} else {

			held ??= store.get().snowDepthCm;
			held = THREE.MathUtils.clamp( held + direction * RATE_CM * dt, 0, MAX_DEPTH_CM );
			store.set( { snowDepthCm: held } );

		}

		draw( Math.round( currentDepthCm() ) );

	}

	return { update };

}
