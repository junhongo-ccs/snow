import pageHtml from 'virtual:page-html'; // index.html (.storybook/main.ts)
// The view at 300 cm, from above and on the street, taken from the page with its UI hidden.
import overviewImage from './backdrops/above.jpg';
import standingImage from './backdrops/street.jpg';
import { createChoiceGroup } from '../ui/choice-group';
import { createMenu } from '../ui/menu';
import { createSnowControls, showHeight } from '../ui/snow-controls';
import { createPerfSwitches } from '../ui/perf-switches';
import { VIEW_HINTS, type ViewKind } from '../ui/view-hints';
import { createLoadingBar } from '../app/loading-bar';
import { createTouchStick } from '../experience/touch-stick';
import type { Scenario } from '../domain/snow/scenario-store';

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
	loading: 'none' | 'progress' | 'done', // the first load's bar: gone, part way, or just done
	progress: number, // %, while loading
	error: string, // the error box's text; empty, it is hidden
	perfOpen: boolean,
	stick: 'idle' | 'pressed',
};

export const DEFAULT_ARGS: ScreenArgs = {
	menuOpen: true,
	view: 'above',
	depth: 150,
	snowing: false,
	clearance: false,
	loading: 'none',
	progress: 40,
	error: '',
	perfOpen: false,
	stick: 'idle',
};

// Controls for the args, shared by the stories.
export const ARG_TYPES = {
	menuOpen: { name: 'メニューを開く', control: 'boolean' },
	view: { name: '視点', control: 'inline-radio', options: [ 'above', 'street' ] },
	depth: { name: '積雪の高さ (cm)', control: { type: 'range', min: 0, max: 300, step: 10 } },
	snowing: { name: '雪を降らせる', control: 'boolean' },
	clearance: { name: '仮想除雪', control: 'boolean' },
	loading: { name: '読み込みの棒', control: 'inline-radio', options: [ 'none', 'progress', 'done' ] },
	progress: { name: '読み込み (%)', control: { type: 'range', min: 0, max: 99, step: 1 } },
	error: { name: 'エラーの文', control: 'text' },
	perfOpen: { name: '重さを調べるを開く', control: 'boolean' },
	stick: { name: 'スティック', control: 'inline-radio', options: [ 'idle', 'pressed' ] },
} as const;

const SAMPLE_PERF = [
	'58 fps（1フレーム 17.2 ms・最も遅い 24.1 ms）',
	'JS の処理 6.3 ms：タイル 2.1・雪 1.4・描画の指示 2.2・その他 0.6',
	'描く回数 412・三角形 186万・メモリ 230 MB',
	'→ JS は軽い。遅いなら GPU（描く側）が重い',
].join( '\n' );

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

	// ── the menu
	const menu = createMenu( { panel: $( '#panel' ), button: $<HTMLButtonElement>( '#menu-toggle' ) } );
	menu.setOpen( a.menuOpen );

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

	}

	setScenario( {} );

	// ── the view's switch, and the hints and the stick that follow it
	const hints = VIEW_HINTS[ ui ];
	const viewSwitch = createChoiceGroup<ViewKind>( $( '#view-presets' ), [
		{ value: 'above', label: '上空から見る' }, { value: 'street', label: '地上から見る' },
	], setView );
	function setView( view: ViewKind ) {

		viewSwitch.setPressed( view );
		$( '#view-hint' ).textContent = hints[ view ];
		body.classList.toggle( 'in-street', view === 'street' );
		backdrop.style.backgroundImage = `url(${ view === 'street' ? standingImage : overviewImage })`;

	}

	setView( a.view );
	viewSwitch.setDisabled( a.loading === 'progress' );

	// ── 重さを調べる: the switches do nothing here; the figures are an example
	createPerfSwitches( { onPlateau() {}, onSnow() {}, pixelRatio: 2, onPixelRatio() {}, root } );
	$( '#perf-figures' ).textContent = SAMPLE_PERF;
	( $( '#perf' ) as HTMLDetailsElement ).open = a.perfOpen;

	// ── the first load's bar
	const loading = $( '#loading' );
	if ( a.loading === 'none' ) loading.classList.add( 'gone' );
	else {

		const bar = createLoadingBar( loading, () => {} );
		if ( a.loading === 'progress' ) bar.update( 0, a.progress / 100, false );
		else bar.update( 1, 1, true );

	}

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

// In the menu, hide all but the kept parts (and the label just before each, if it has one).
function keepInMenu( panel: HTMLElement, keep: string[] ) {

	const kept = new Set<Element>( [ panel.querySelector( 'h1' )! ] );
	for ( const sel of keep ) {

		for ( const el of panel.querySelectorAll( sel ) ) {

			kept.add( el );
			const label = el.previousElementSibling;
			if ( label?.classList.contains( 'control-label' ) ) kept.add( label );

		}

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
