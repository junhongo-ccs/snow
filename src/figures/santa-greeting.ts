import * as THREE from 'three';
import { createSantaMessages } from './santa-messages';
import { LAND, createSantaShow, type SantaPose } from './santa-show';
import { createSantaVoice } from './santa-voice';

// Words over Santa's head when he is pressed (the user, 2026-12-11; which ones: santa-messages.ts):
// a click or tap on a PC or a phone, the right hand's ray and trigger in VR (xr-hand-panel.ts).
//
// Only from within REACH. Pressing a dot of a pixel or two far away is not finding him (the user:
// "1ｐｘのものを押されても見つけたことにはならない"); from 30 m he stands about 38 px tall on a PC.
// 降参 lands right in front of him (main.ts), and is greeted too (the user's call).
//
// A speech bubble standing over him, turned to the eye: the same thing on a page and in VR, tied
// to where he was found. After naisui-3d's billboard.ts. It goes after SHOWN seconds; no button to
// close it, as it hides little of the view.
//
// He hops and stars fly around him too, and the bubble swells out of his head (santa-show.ts). A
// device set to show less motion gets the bubble alone. Either way he laughs; the stars chime as they burst (santa-voice.ts).
//
// Showing that he can be pressed: on a PC the cursor turns to a hand over him, in VR he glows and
// the controller ticks. A phone has no cursor and nothing to hover with: nothing there.

const REACH = 30; // m from the eye to his middle, height included (as the radar measures)
const HIT_RADIUS = 1; // m around his middle: he is 1.5 m tall and about 1.2 m wide
const SHOWN = 4; // s
const FADE = 0.5; // s, at the end of SHOWN
const SIZE = 0.075; // a one-line bubble's height over its distance: the same size on screen, near or far
// (about 57 px on an 800 px tall view; at 0.05 the words were only about 12 px, until 2026-12-15)
const GAP = 0.15; // between his hat and the bubble's tail, of a one-line bubble's height: the same on
// screen near or far (a gap in meters showed wide close up, the bubble being small there)
const TAP_SLOP = { mouse: 6, touch: 12 }; // px a click or tap may move (as street-view.ts)

const INK = '#1d2633';

// px of the bubble's canvas. The bubble is as wide and as high as its words, at the canvas's bottom
// middle; the canvas holds the largest: two lines of 10 characters.
const FONT = 64, LINE = 78, PAD_X = 60, BODY = 150, TAIL = 44;
const W = 10 * FONT + 2 * PAD_X + 20, H = BODY + LINE + TAIL;
const ONE_LINE = BODY + TAIL;

// The bubble on its canvas: white, a dark edge and the words, its tail at the bottom middle.
//
// Drawn again each time he is greeted: Chrome may throw a canvas's pixels away while the tab is
// in the background, and the bubble then showed as nothing (seen while testing, 2026-12-11).
function paintBubble( canvas: HTMLCanvasElement, text: string ) {

	const edge = 6;
	const ctx = canvas.getContext( '2d' )!;
	ctx.clearRect( 0, 0, W, H );
	ctx.font = `bold ${ FONT }px system-ui, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`;
	const lines = text.split( '\n' );
	const widest = Math.max( ...lines.map( line => ctx.measureText( line ).width ) );
	const w = Math.min( W, widest + 2 * PAD_X );
	const middle = W / 2, bottom = H - TAIL, top = bottom - BODY - ( lines.length - 1 ) * LINE;
	const x0 = middle - w / 2 + edge / 2, y0 = top + edge / 2, x1 = middle + w / 2 - edge / 2, y1 = bottom - edge / 2, r = 48;
	ctx.beginPath();
	ctx.moveTo( x0 + r, y0 );
	ctx.arcTo( x1, y0, x1, y1, r );
	ctx.arcTo( x1, y1, x0, y1, r );
	ctx.lineTo( middle + 26, y1 );
	ctx.lineTo( middle, H - edge );
	ctx.lineTo( middle - 26, y1 );
	ctx.arcTo( x0, y1, x0, y0, r );
	ctx.arcTo( x0, y0, x1, y0, r );
	ctx.closePath();
	ctx.fillStyle = '#fff';
	ctx.fill();
	ctx.lineWidth = edge;
	ctx.lineJoin = 'round';
	ctx.strokeStyle = INK;
	ctx.stroke();
	ctx.fillStyle = INK;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	lines.forEach( ( line, i ) => ctx.fillText( line, middle, top + BODY / 2 + 2 + i * LINE, W - PAD_X ) );

}

const lessMotion = matchMedia( '(prefers-reduced-motion: reduce)' );

export function createSantaGreeting( { scene, where, setPose, reducedMotion = () => lessMotion.matches }: {
	scene: THREE.Scene,
	where: () => { seat: THREE.Vector3, middle: THREE.Vector3, top: THREE.Vector3, facing: THREE.Vector3 } | null,
	// null until he sits (santa.ts)
	setPose: ( pose: SantaPose ) => void, // hops him
	reducedMotion?: () => boolean,
} ) {

	const canvas = document.createElement( 'canvas' );
	canvas.width = W;
	canvas.height = H;
	const texture = new THREE.CanvasTexture( canvas );
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 4;
	const aspect = canvas.width / canvas.height;
	const material = new THREE.MeshBasicMaterial( { map: texture, transparent: true, depthTest: false, fog: false } );
	// Its origin at the tail's tip, so it turns about the point over his hat.
	const bubble = new THREE.Mesh( new THREE.PlaneGeometry( 1, 1 ).translate( 0, 0.5, 0 ), material );
	bubble.renderOrder = 50; // over the scene, a wall or snow never hides it; under VR's hand panel
	bubble.visible = false;
	scene.add( bubble );

	const show = createSantaShow( { scene } );
	const voice = createSantaVoice();
	const messageAt = createSantaMessages();
	let shownFor = Infinity;
	const sphere = new THREE.Sphere( new THREE.Vector3(), HIT_RADIUS );
	const meet = new THREE.Vector3();

	// How far along the ray it meets him, or null: he hasn't sat, is out of reach, or is missed.
	// Buildings in between aren't asked about: within 30 m of a roof's edge, he is seldom hidden.
	function hit( ray: THREE.Ray, eye: THREE.Vector3 ): number | null {

		const at = where();
		if ( ! at || eye.distanceTo( at.middle ) > REACH ) return null;
		sphere.center.copy( at.middle );
		return ray.intersectSphere( sphere, meet ) ? ray.origin.distanceTo( meet ) : null;

	}

	// From the start again, if he is still being greeted. Says how long until he lands from his hop
	// (s), for the controller to tick then; null if he doesn't hop.
	function greet(): number | null {

		const at = where();
		if ( ! at ) return null;
		const reduced = reducedMotion();
		shownFor = 0;
		paintBubble( canvas, messageAt( at.seat ) );
		texture.needsUpdate = true;
		show.play( { seat: at.seat, facing: at.facing, reduced } );
		voice.play( { stars: ! reduced } );
		return reduced ? null : LAND;

	}

	// Cut short, as he goes elsewhere.
	function stop() {

		shownFor = Infinity;
		show.stop();
		voice.stop();

	}

	// Call once a frame, after santa.update(), with the eye (the camera's, the headset's in VR) and
	// the drawn viewport's height (px).
	function update( dt: number, eye: THREE.Vector3, viewportHeight: number ) {

		shownFor += dt;
		show.update( dt, eye, viewportHeight );
		setPose( show.pose() );
		const at = where();
		bubble.visible = at !== null && shownFor < SHOWN;
		if ( ! at || ! bubble.visible ) return;
		const oneLine = eye.distanceTo( at.top ) * SIZE * show.bubbleSize();
		bubble.visible = oneLine > 0; // not yet swelling
		if ( ! bubble.visible ) return;
		bubble.position.copy( at.top ).setY( at.top.y + oneLine * GAP );
		const height = oneLine * H / ONE_LINE;
		bubble.scale.set( height * aspect, height, 1 );
		bubble.lookAt( eye );
		material.opacity = Math.min( 1, ( SHOWN - shownFor ) / FADE );

	}

	// On a page (PC, phone): a click or tap on him greets; on a PC the cursor turns to a hand over
	// him. `enabled` false (in VR) leaves the canvas alone.
	function watchPointer( { canvas: element, camera, enabled }: {
		canvas: HTMLElement,
		camera: THREE.Camera,
		enabled: () => boolean,
	} ) {

		const raycaster = new THREE.Raycaster();
		const ndc = new THREE.Vector2();
		const eye = new THREE.Vector3();

		function hitsAt( clientX: number, clientY: number ) {

			const rect = element.getBoundingClientRect();
			ndc.set( ( clientX - rect.left ) / rect.width * 2 - 1, - ( clientY - rect.top ) / rect.height * 2 + 1 );
			raycaster.setFromCamera( ndc, camera );
			return hit( raycaster.ray, camera.getWorldPosition( eye ) ) !== null;

		}

		// Whether a pointer event lands on him (street-view.ts asks, so as not to walk there too).
		const hits = ( e: PointerEvent ) => enabled() && hitsAt( e.clientX, e.clientY );

		let press: { id: number, x: number, y: number, moved: number } | null = null;
		let mouse: { x: number, y: number } | null = null; // where the mouse is, over the canvas
		element.addEventListener( 'pointerdown', e => {

			if ( ! press ) press = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };

		} );
		element.addEventListener( 'pointermove', e => {

			if ( e.pointerType === 'mouse' ) mouse = { x: e.clientX, y: e.clientY };
			if ( e.pointerId !== press?.id ) return;
			press.moved += Math.abs( e.clientX - press.x ) + Math.abs( e.clientY - press.y );
			press.x = e.clientX;
			press.y = e.clientY;

		} );
		element.addEventListener( 'pointerup', e => {

			if ( e.pointerId !== press?.id ) return;
			const click = press.moved < ( e.pointerType === 'mouse' ? TAP_SLOP.mouse : TAP_SLOP.touch );
			press = null;
			if ( click && hits( e ) ) greet();

		} );
		element.addEventListener( 'pointercancel', () => ( press = null ) );
		element.addEventListener( 'pointerleave', () => ( mouse = null ) );

		// Each frame: the hand cursor follows the view moving under a still mouse too (keys, glides).
		let pointing = false;
		function update() {

			const now = mouse !== null && press === null && enabled() && hitsAt( mouse.x, mouse.y );
			if ( now === pointing ) return;
			pointing = now;
			element.style.cursor = now ? 'pointer' : '';

		}

		return { hits, update };

	}

	return { hit, greet, stop, update, watchPointer, setMuted: voice.setMuted, dispose: voice.dispose };

}

export type SantaGreeting = ReturnType<typeof createSantaGreeting>;
