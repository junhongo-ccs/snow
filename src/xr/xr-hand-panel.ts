import * as THREE from 'three';
import { PANEL_PX, PANEL_WIDTH, SCALE, itemAt, paintPanel, type PanelContent, type PanelHit, type PanelItem, type PanelState, type PanelView } from './hand-panel-face';
import type { Radar } from '../ui/santa-radar';

// The panel on the left hand in VR, like the page's menu (its face: hand-panel-face.ts), pressed
// with the right hand: a ray from the right controller points, the right trigger presses (the
// user, 2026-12-09). On the hand, and followed by it, so a video shows at once that this is VR
// (the user's idea, from naisui-3d, where it worked for the articles).
//
// Pressing is a click: the trigger pulled on an item and let go on the same one. The item under
// the ray lights, and the controller ticks on coming onto one, as VR has no cursor to see.
//
// Off the panel, the same ray and trigger press a figure in the scene (Santa, santa-greeting.ts):
// it lights while pointed at, the controller ticks, and the ray reaches out to it.

const DEG = Math.PI / 180;
// The face's 14px label is 40 canvas px (hand-panel-face.ts), 1.2° of view at about 0.4 m.
const PX_PER_M = 40 / ( 0.4 * Math.tan( 1.2 * DEG ) );
const RAY_LENGTH = 1; // m, pointing at nothing
const REDRAW_EVERY = 0.1; // s, as the radar moves with the head (pressing redraws at once)

export type PanelReading = { cm: number, targetCm: number, santa: boolean, radar: Radar | null };

export function createXRHandPanel( { renderer, rig, content, read, onPreset, onView, onSanta, onRetry, figure }: {
	renderer: THREE.WebGLRenderer,
	rig: THREE.Group,
	content: PanelContent,
	read: () => PanelReading,
	onPreset: ( cm: number ) => void,
	onView: ( view: PanelView ) => void,
	onSanta: () => void,
	onRetry: () => void, // 再挑戦: Santa elsewhere, the user back at the start
	figure?: {
		hit: ( ray: THREE.Ray ) => number | null, // how far along the ray it is met, or null
		onPoint: ( on: boolean ) => void, // pointed at, or no longer
		onPress: () => number | null, // s until it lands from its hop, felt too; null if it doesn't
	},
} ) {

	// The face, drawn on a canvas of its tallest; the mesh shows only the part in use, from the top.
	const canvas = document.createElement( 'canvas' );
	canvas.width = PANEL_PX.width;
	canvas.height = PANEL_PX.height;
	const ctx = canvas.getContext( '2d' )!;
	const texture = new THREE.CanvasTexture( canvas );
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 4;
	const geometry = new THREE.PlaneGeometry( 1, 1 ).translate( 0, 0.5, 0 ); // its bottom on the hand
	const panel = new THREE.Mesh( geometry, new THREE.MeshBasicMaterial( {
		map: texture, transparent: true, depthTest: false, fog: false,
	} ) );
	panel.renderOrder = 100; // over the scene, so snow or a wall never hides it
	// Above the left controller, tilted back toward the face, as a tablet held low.
	const holder = new THREE.Group();
	holder.position.set( 0, 0.05, - 0.03 );
	holder.rotation.x = - 50 * DEG;
	holder.add( panel );
	holder.visible = false;

	// The ray from the right controller.
	const ray = new THREE.Line(
		new THREE.BufferGeometry().setFromPoints( [ new THREE.Vector3( 0, 0, 0 ), new THREE.Vector3( 0, 0, - 1 ) ] ),
		new THREE.LineBasicMaterial( { color: 0xffffff, transparent: true, opacity: 0.5, depthTest: false, fog: false } ),
	);
	ray.renderOrder = 101;
	ray.scale.z = RAY_LENGTH;
	let pointer: THREE.XRTargetRaySpace | null = null;

	// The grips (where the hand holds) and the target rays (where it points), as children of the
	// rig so they move with it. The panel goes on the left grip, the ray on the right target ray.
	for ( let i = 0; i < 2; i ++ ) {

		const grip = renderer.xr.getControllerGrip( i );
		const aim = renderer.xr.getController( i );
		rig.add( grip, aim );
		grip.addEventListener( 'connected', ( e: { data?: XRInputSource } ) => {

			if ( e.data?.handedness !== 'left' ) return;
			grip.add( holder );
			holder.visible = true;

		} );
		grip.addEventListener( 'disconnected', () => {

			if ( holder.parent !== grip ) return;
			grip.remove( holder );
			holder.visible = false;

		} );
		aim.addEventListener( 'connected', ( e: { data?: XRInputSource } ) => {

			if ( e.data?.handedness !== 'right' ) return;
			aim.add( ray );
			pointer = aim;

		} );
		aim.addEventListener( 'disconnected', () => {

			if ( pointer !== aim ) return;
			aim.remove( ray );
			pointer = null;

		} );

	}

	let view: PanelView | null = 'street';
	let open: PanelState[ 'open' ] = null;
	let hover: PanelItem | null = null;
	let held: PanelItem | null = null; // what the trigger was pulled on
	let pointing = false; // the ray on the figure
	let heldOnFigure = false; // the trigger pulled on the figure
	let triggerWasDown = false;
	let hits: PanelHit[] = [];
	let height = 0; // CSS px of the face in use
	let drawn = '', drawnRadar = '', sinceDraw = Infinity;

	// Each time VR is entered: on the street, folded.
	renderer.xr.addEventListener( 'sessionstart', () => {

		view = 'street';
		open = null;
		held = null;

	} );
	renderer.xr.addEventListener( 'sessionend', () => {

		if ( pointing ) figure?.onPoint( false );
		pointing = false;
		heldOnFigure = false;

	} );

	function draw( dt: number ) {

		const r = read();
		const state: PanelState = {
			cm: r.cm, targetCm: r.targetCm, view, santa: r.santa, radar: r.radar, open, hover,
			pressed: held !== null && held === hover ? held : null,
		};
		const key = JSON.stringify( [ state.cm, state.targetCm, view, state.santa, state.radar !== null, open, hover, state.pressed ] );
		// The radar as drawn: its dot to a few degrees and pixels, the meters to ten.
		const radarKey = r.radar ? [
			Math.round( r.radar.angle / ( 4 * DEG ) ), Math.round( Math.min( r.radar.across / 200, 1 ) * 30 ), Math.round( r.radar.distance / 10 ),
		].join() : '';
		sinceDraw += dt;
		if ( key === drawn && ( radarKey === drawnRadar || sinceDraw < REDRAW_EVERY ) ) return;
		drawn = key;
		drawnRadar = radarKey;
		sinceDraw = 0;
		( { height, hits } = paintPanel( ctx, content, state ) );
		texture.needsUpdate = true;
		// Show the face's height, from the top of the canvas (its v = 1).
		const shown = height * SCALE / PANEL_PX.height;
		texture.repeat.set( 1, shown );
		texture.offset.set( 0, 1 - shown );
		panel.scale.set( PANEL_PX.width / PX_PER_M, height * SCALE / PX_PER_M, 1 );

	}

	const raycaster = new THREE.Raycaster();
	const found: THREE.Intersection[] = [];

	function press( item: PanelItem ) {

		if ( item.startsWith( 'preset:' ) ) onPreset( Number( item.slice( 7 ) ) );
		else if ( item.startsWith( 'view:' ) ) {

			view = item.slice( 5 ) as PanelView;
			onView( view );

		} else if ( item === 'santa' ) {

			view = null;
			onSanta();

		} else if ( item === 'retry' ) {

			view = 'street'; // back where VR starts
			onRetry();

		} else if ( item.startsWith( 'fold:' ) ) {

			const fold = item.slice( 5 ) as NonNullable<PanelState[ 'open' ]>;
			open = open === fold ? null : fold;

		}

	}

	function tick( source: XRInputSource | undefined, strength: number, ms: number ) {

		source?.gamepad?.hapticActuators?.[ 0 ]?.pulse( strength, ms );

	}

	function update( dt: number ) {

		const session = renderer.xr.getSession();
		if ( ! session ) return;
		let right: XRInputSource | undefined;
		for ( const src of session.inputSources ) if ( src.handedness === 'right' ) right = src;

		// What the ray points at: the panel first, then the figure.
		let now: PanelItem | null = null;
		let onFigure = false;
		if ( pointer ) {

			rig.updateMatrixWorld( true );
			raycaster.setFromXRController( pointer );
			let length = RAY_LENGTH;
			if ( holder.visible ) {

				found.length = 0;
				panel.raycast( raycaster, found );
				const hit = found[ 0 ];
				if ( hit?.uv ) {

					now = itemAt( hits, hit.uv.x * PANEL_WIDTH, ( 1 - hit.uv.y ) * height );
					length = hit.distance;

				}

			}

			const at = now === null && figure ? figure.hit( raycaster.ray ) : null;
			if ( at !== null ) {

				onFigure = true;
				length = at;

			}

			ray.scale.z = length;

		}

		if ( now !== hover && now ) tick( right, 0.2, 10 );
		hover = now;
		if ( onFigure !== pointing ) {

			if ( onFigure ) tick( right, 0.2, 10 );
			figure?.onPoint( onFigure );
			pointing = onFigure;

		}

		// The right trigger: pulled on an item, let go on the same one.
		const down = !! right?.gamepad?.buttons[ 0 ]?.pressed;
		if ( down && ! triggerWasDown ) {

			held = hover;
			heldOnFigure = pointing;

		}

		if ( ! down && triggerWasDown ) {

			if ( held && held === hover ) {

				press( held );
				tick( right, 0.6, 30 );

			} else if ( heldOnFigure && pointing ) {

				const landsIn = figure?.onPress() ?? null;
				tick( right, 0.6, 30 );
				const hand = right;
				if ( landsIn !== null ) setTimeout( () => tick( hand, 0.4, 40 ), landsIn * 1000 );

			}

			held = null;
			heldOnFigure = false;

		}

		triggerWasDown = down;
		draw( dt );

	}

	return { update };

}
