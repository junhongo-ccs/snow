import * as THREE from 'three';
import { MAX_DEPTH_CM, SNOWFALL_LABELS, snowfallIntensity, type ScenarioStore } from '../domain/snow/scenario-store';

// The snow in VR (M02 on the Quest): hold A on the right controller to deepen it, B to make it
// shallower; X on the left starts and stops the falling snow, which falls harder the deeper the
// snow (M05, scenario-store.ts); Y switches the virtual clearance of the roads on and off (M06).
// So the four face buttons are all the snow's (the user, 2026-12-09: the clearance was on the
// right grip, and Y took the user back to the start, pressed by mistake for a snow button). A card over the left
// hand says the depth, the fall and the clearance, and that it is a scenario (spec F06: always on
// screen; the PC's panel isn't seen in VR). The feet ride on the snow as it changes (M10).

const RATE_CM = 100; // cm/s while A or B is held: 0 → 300 cm in 3 s

// The card's text, from naisui-3d's type scale (its CLAUDE.md, 文字の大きさ): on the left hand,
// about 0.4 m from the eyes, "label" text is 1.2° of view.
const DEG = Math.PI / 180;
const HAND_DISTANCE = 0.4; // m
const FONT_PX = 40; // canvas px of the text
const PX_PER_M = FONT_PX / ( HAND_DISTANCE * Math.tan( 1.2 * DEG ) );
export const CARD_PX = { width: 800, height: 184 };

export type CardState = { cm: number, fall: string, clearance: boolean, fps: number };

// The card's face, on its canvas (CARD_PX). Also drawn by Storybook (src/stories/vr.stories.ts).
export function drawCard( ctx: CanvasRenderingContext2D, { cm, fall, clearance, fps }: CardState ) {

	ctx.clearRect( 0, 0, CARD_PX.width, CARD_PX.height );
	ctx.fillStyle = 'rgba(22, 28, 36, 0.85)';
	ctx.beginPath();
	ctx.roundRect( 0, 0, CARD_PX.width, CARD_PX.height, 20 );
	ctx.fill();
	ctx.fillStyle = '#e8edf2';
	ctx.textBaseline = 'middle';
	ctx.font = `bold ${ FONT_PX }px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
	ctx.fillText( `仮想シナリオ：積雪 ${ cm } cm・降雪 ${ fall }`, 24, 40 );
	ctx.fillText( clearance ? '仮想除雪 入（広い車道・模式）' : '仮想除雪 切', 24, 92 );
	ctx.font = `${ FONT_PX }px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
	ctx.fillStyle = '#a3afbc';
	ctx.fillText( `A/B: 積雪　X: 降雪　Y: 除雪　${ fps } fps`, 24, 146 );

}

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

	let shown = '';
	function draw( cm: number, fps: number ) {

		const fall = SNOWFALL_LABELS[ snowfallIntensity( store.get() ) ];
		const clearance = store.get().clearance;
		const key = `${ cm }/${ fall }/${ clearance }/${ fps }`;
		if ( key === shown ) return;
		shown = key;
		drawCard( ctx, { cm, fall, clearance, fps } );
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
	let xWasDown = false;
	let yWasDown = false;
	// Frames per second, for seeing on the headset how it runs (M09), shown every half second.
	let frames = 0, elapsed = 0, fps = 0;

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

		frames ++;
		elapsed += dt;
		if ( elapsed >= 0.5 ) {

			fps = Math.round( frames / elapsed );
			frames = 0;
			elapsed = 0;

		}

		draw( Math.round( currentDepthCm() ), fps );

	}

	return { update };

}
