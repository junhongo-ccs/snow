import pageHtml from 'virtual:page-html'; // index.html (.storybook/main.ts)
// The view at 300 cm, from above and on the street, taken from the page with its UI hidden.
import overviewImage from './backdrops/above.jpg';
import standingImage from './backdrops/street.jpg';
import { createChoiceGroup } from '../ui/choice-group';
import { createMenu } from '../ui/menu';
import { createSnowControls, showHeight } from '../ui/snow-controls';
import { VIEW_LABELS, showHowTo, type ViewKind } from '../ui/view-hints';
import { fillLoadingTips } from '../ui/loading-tips';
import { foldCreditsIntoMenu } from '../ui/credits';
import { createMuteButton } from '../ui/mute-button';
import { createLoadingBar } from '../app/loading-bar';
import { createTouchStick } from '../experience/touch-stick';
import { drawRadar, radarWords } from '../ui/santa-radar';
import { SANTA_COMES_OVER_CM, type Scenario } from '../domain/snow/scenario-store';
import { VRButton } from 'three/addons/webxr/VRButton.js';

// Puts the page's own screen (index.html, style.css) into a story, without the 3D view: a capture
// of it lies behind instead. The buttons are made by the same code as the page's (src/ui), so what
// is seen here is what the page shows; they work here too, on the story's own state.

export type UI = 'pc' | 'touch';

export type ScreenArgs = {
	menuOpen: boolean,
	view: ViewKind,
	depth: number, // cm
	snowing: boolean,
	clearance: boolean,
	loading: 'none' | 'progress' | 'done' | 'missing', // the first load's bar: gone, part way, just done, or
	// done with some buildings never loaded
	progress: number, // %, while loading
	tip: 'controls' | 'santa', // the card shown while loading (they don't turn here)
	error: string, // the error box's text; empty, it is hidden
	stick: 'idle' | 'pressed',
	muted: boolean, // Santa's sound off
	headset: boolean, // opened in a headset's browser (the Quest's): no menu, only ENTER VR
	santa: boolean, // Santa sat on a roof: サンタレーダー and 降参（サンタの場所へ） show in the menu
};

export const DEFAULT_ARGS: ScreenArgs = {
	menuOpen: true,
	view: 'above',
	depth: 150,
	snowing: false,
	clearance: false,
	loading: 'none',
	progress: 40,
	tip: 'controls',
	error: '',
	stick: 'idle',
	muted: false,
	headset: false,
	santa: true,
};

// Controls for the args, shared by the stories.
export const ARG_TYPES = {
	menuOpen: { name: 'メニューを開く', control: 'boolean' },
	view: { name: '視点', control: 'inline-radio', options: [ 'above', 'street' ] },
	depth: { name: '積雪の高さ (cm)', control: { type: 'range', min: 0, max: 300, step: 10 } },
	snowing: { name: '雪を降らせる', control: 'boolean' },
	clearance: { name: '仮想除雪', control: 'boolean' },
	loading: { name: '読み込みの窓', control: 'inline-radio', options: [ 'none', 'progress', 'done', 'missing' ] },
	progress: { name: '読み込み (%)', control: { type: 'range', min: 0, max: 99, step: 1 } },
	tip: { name: '読み込み中のカード', control: 'inline-radio', options: [ 'controls', 'santa' ] },
	error: { name: 'エラーの文', control: 'text' },
	stick: { name: 'スティック', control: 'inline-radio', options: [ 'idle', 'pressed' ] },
	muted: { name: 'サンタをミュートした', control: 'boolean' },
	headset: { name: 'Quest のブラウザ', control: 'boolean' },
	santa: { name: 'サンタが座った', control: 'boolean' },
} as const;

const page = new DOMParser().parseFromString( pageHtml, 'text/html' );

export function mountScreen( args: Partial<ScreenArgs>, ui: UI, { only, keep }: {
	only?: string[], // the screen's top-level parts to show (#menu-toggle, #panel, #loading…); all if left out
	keep?: string[], // in the menu, the parts to show; all if left out
} = {} ) {

	const a = { ...DEFAULT_ARGS, ...args };
	const body = document.body;
	// What a story before this one left on the body (the stories share the page).
	body.className = '';
	body.classList.toggle( 'touch-ui', ui === 'touch' );
	if ( a.loading !== 'progress' ) body.classList.add( 'loaded' );

	const root = document.createElement( 'div' );
	root.className = 'story-screen';
	const backdrop = document.createElement( 'div' );
	backdrop.className = 'story-backdrop';
	root.append( backdrop );
	for ( const node of page.body.children ) {

		if ( node.tagName === 'SCRIPT' ) continue;
		root.append( document.importNode( node, true ) );

	}

	const $ = <T extends HTMLElement = HTMLElement>( sel: string ) => root.querySelector( sel ) as T;
	if ( ui === 'touch' ) foldCreditsIntoMenu( root );

	// ── the menu
	const menu = createMenu( { panel: $( '#panel' ), button: $<HTMLButtonElement>( '#menu-toggle' ) } );
	menu.setOpen( a.menuOpen );

	// ── Santa's radar and give-up, once he sits (main.ts): here he is ahead and to the right, 120 m
	// across and 30 m up, or away without snow; the button goes nowhere
	$( '#santa-part' ).hidden = ! a.santa;
	const radarCanvas = $<HTMLCanvasElement>( '#santa-radar' );
	const ratio = devicePixelRatio;
	radarCanvas.width = radarCanvas.height = 80 * ratio;
	const radarContext = radarCanvas.getContext( '2d' )!;
	radarContext.scale( ratio, ratio );
	function showSanta( here: boolean ) {

		const radar = here ? { angle: 40 * Math.PI / 180, across: 120, distance: Math.hypot( 120, 30 ) } : null;
		radarContext.clearRect( 0, 0, 80, 80 );
		drawRadar( radarContext, 40, 40, 40, radar, { line: '#3a4654', text: '#e8edf2', background: '#161c24' } );
		$( '#santa-distance' ).textContent = radarWords( radar );
		for ( const sel of [ '#santa-button', '#santa-retry' ] ) $<HTMLButtonElement>( sel ).disabled = ! here;

	}

	// ── the snow controls, on the story's own scenario
	let scenario: Scenario = { snowDepthCm: a.depth, snowing: a.snowing, clearance: a.clearance };
	const snowControls = createSnowControls( {
		onDepth: cm => setScenario( { snowDepthCm: cm } ),
		onSnowing: on => setScenario( { snowing: on } ),
		onClearance: on => setScenario( { clearance: on } ),
		root,
	} );
	function setScenario( change: Partial<Scenario> ) {

		scenario = { ...scenario, ...change };
		snowControls.show( scenario );
		showHeight( scenario.snowDepthCm, root );
		showSanta( scenario.snowDepthCm > SANTA_COMES_OVER_CM );

	}

	setScenario( {} );

	// ── the view's switch, and the hints and the stick that follow it
	const viewSwitch = createChoiceGroup<ViewKind>( $( '#view-presets' ), [
		{ value: 'above', label: VIEW_LABELS.above }, { value: 'street', label: VIEW_LABELS.street },
	], setView );
	function setView( view: ViewKind ) {

		viewSwitch.setPressed( view );
		showHowTo( ui, view, root );
		body.classList.toggle( 'in-street', view === 'street' );
		backdrop.style.backgroundImage = `url(${ view === 'street' ? standingImage : overviewImage })`;

	}

	setView( a.view );
	viewSwitch.setDisabled( a.loading === 'progress' );

	// ── the first load's window
	const loading = $( '#loading' );
	fillLoadingTips( a.headset ? 'vr' : ui, root );
	menu.setLocked( a.loading === 'progress' );
	if ( a.loading === 'none' ) loading.classList.add( 'gone' );
	else {

		const bar = createLoadingBar( loading, () => {} );
		bar.showTip( a.tip === 'santa' ? 1 : 0 );
		if ( a.loading === 'progress' ) bar.update( 0, a.progress / 100, false );
		else bar.update( 1, 1, true, a.loading === 'missing' ? [ '建物' ] : [] );

	}

	// ── Santa's sound (nothing sounds here)
	const muteButton = createMuteButton( $<HTMLButtonElement>( '#mute-button' ), muted => muteButton.setMuted( muted ) );
	muteButton.setMuted( a.muted );
	$( '#mute-button' ).inert = a.loading === 'progress';

	// ── errors
	const errorBox = $( '#status-errors' );
	errorBox.hidden = a.error === '';
	errorBox.textContent = a.error;

	// ── the stick (shown on the street with the phone's UI); pressed: a thumb held up and right
	const zone = $( '#stick-zone' );
	createTouchStick( zone );
	if ( a.stick === 'pressed' ) {

		zone.classList.add( 'active' );
		const base = zone.querySelector<HTMLElement>( '.stick-base' )!;
		Object.assign( base.style, { left: '120px', top: 'calc(100% - 140px)', right: 'auto', bottom: 'auto' } );
		zone.querySelector<HTMLElement>( '.stick-knob' )!.style.transform = 'translate(24px, -36px)';

	}

	// ── in a headset's browser, as main.ts does when VR can be entered
	if ( a.headset ) {

		body.classList.add( 'headset' );
		root.append( enterVRButton() );

	}

	// ── one part only
	if ( only ) {

		for ( const node of root.children ) {

			if ( node === backdrop ) continue;
			if ( ! only.some( sel => node.matches( sel ) ) ) ( node as HTMLElement ).hidden = true;

		}

	}

	if ( keep ) keepInMenu( $( '#panel' ), keep );

	return root;

}

// three.js's own VR button (as xr-entry.ts makes it), in its ENTER VR state. It shows that only
// where the browser says VR can be entered, so for the moment it is made, the browser is told to
// say yes; the real one is back once the button has shown itself. Clicking it does nothing here.
function enterVRButton() {

	const yes = Promise.resolve( true );
	Object.defineProperty( navigator, 'xr', { configurable: true, value: { isSessionSupported: () => yes } } );
	const button = VRButton.createButton( {} as never ) as HTMLButtonElement;
	yes.then( () => {

		delete ( navigator as { xr?: unknown } ).xr; // the browser's own again
		button.onclick = null;

	} );
	return button;

}

// In the menu, hide all but the kept parts.
function keepInMenu( panel: HTMLElement, keep: string[] ) {

	const kept = new Set<Element>( [ panel.querySelector( 'h1' )! ] );
	for ( const sel of keep ) {

		for ( const el of panel.querySelectorAll( sel ) ) kept.add( el );

	}

	// Show what is kept, and what holds it; hide the rest.
	const walk = ( el: Element ): boolean => {

		if ( kept.has( el ) ) return true;
		let any = false;
		for ( const child of el.children ) if ( walk( child ) ) any = true;
		if ( ! any ) ( el as HTMLElement ).hidden = true;
		return any;

	};

	for ( const child of panel.children ) walk( child );

}
