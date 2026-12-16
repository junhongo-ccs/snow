// The face of the panel on the left hand in VR (xr-hand-panel.ts): its layout, what can be pointed
// at on it, and its drawing on a canvas. Like the page's menu, with only what VR needs from it
// (2026-12-09, the user): the snow's height as a tag, its presets, the view (上空へ・下りる),
// 降参（サンタの場所へ） and 再挑戦, and how to move and the credits, folded. Falling snow and the clearance
// are on X and Y, and seen in the scene. Also drawn by Storybook (src/stories/vr.stories.ts).
//
// Laid out in the page's CSS px and drawn at SCALE canvas px each: a 14px label is 40 canvas px,
// 1.2° of view on the left hand, about 0.4 m from the eyes (naisui-3d's type scale, its
// CLAUDE.md, 文字の大きさ). The colors are the page's (style.css).

import { AWAY_WORDS, drawRadar, radarWords, type Radar } from '../ui/santa-radar';

export const PANEL_WIDTH = 320; // CSS px, as the page's menu
export const SCALE = 40 / 14; // canvas px per CSS px
export const PANEL_MAX_HEIGHT = 760; // CSS px, with a folded part open (how to move, the tallest)
export const PANEL_PX = { width: Math.round( PANEL_WIDTH * SCALE ), height: Math.round( PANEL_MAX_HEIGHT * SCALE ) };

export type PanelView = 'above' | 'street';
export type PanelFold = 'howto' | 'credits';
export type PanelItem = `preset:${ number }` | `view:${ PanelView }` | 'santa' | 'retry' | `fold:${ PanelFold }`;

export type PanelState = {
	cm: number, // the snow's height now, as it moves
	targetCm: number, // the height chosen: its preset shows pressed
	view: PanelView | null, // where the last 上空へ・下りる took the user (null after Santa)
	santa: boolean, // Santa sits on a roof: 降参 shows
	radar: Radar | null, // Santa from the user, for the radar above 降参 (src/ui/santa-radar.ts); null
	// while he is away, without snow: 降参 and 再挑戦 can't be pressed then
	open: PanelFold | null,
	hover: PanelItem | null, // under the right hand's ray
	pressed: PanelItem | null, // under the ray while the right trigger is held
};

// What the panel says, read from the page (index.html), so the menu and the panel say the same.
export type PanelContent = {
	title: string,
	presets: number[],
	howto: string[],
	credits: string[],
	santaIcon: string[], // its paths, in a 20 × 20 box
	retryIcon: string[], // in Material Symbols' box, 960 × 960 up from the baseline
};

export function panelContent( page: ParentNode, presets: number[] ): PanelContent {

	const texts = ( sel: string ) => [ ...page.querySelectorAll( sel ) ].map( el => el.textContent!.replace( /\s+/g, ' ' ).trim() );
	const paths = ( sel: string ) => [ ...page.querySelectorAll( sel ) ].map( p => p.getAttribute( 'd' )! );
	return {
		title: texts( '#panel h1' )[ 0 ] ?? '',
		presets,
		howto: texts( '#vr-hint li' ),
		credits: texts( '#attribution .nb' ),
		santaIcon: paths( '#santa-button svg path' ),
		retryIcon: paths( '#santa-retry svg path' ),
	};

}

export type PanelHit = { item: PanelItem, x: number, y: number, w: number, h: number }; // CSS px

const PAD = 16;
const RULE = 12; // above and below a line between parts
const FONT_FAMILY = 'system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif';
const VIEW_LABELS: Record<PanelView, string> = { above: '上空へ', street: '下りる' };
const RADAR_SIZE = 80; // CSS px across
const AWAY_ALPHA = 0.5; // of 降参 and 再挑戦 while Santa is away (style.css .santa-button:disabled)
const FOLD_LABELS: Record<PanelFold, string> ={ howto: '操作方法', credits: '出典' };

function colors() {

	const css = getComputedStyle( document.documentElement );
	const v = ( name: string, fallback: string ) => css.getPropertyValue( name ).trim() || fallback;
	return {
		panel: '#161c24', // the menu's background, solid: the panel is seen over the town
		text: v( '--text', '#e8edf2' ),
		muted: v( '--muted', '#a3afbc' ),
		line: v( '--line', '#3a4654' ),
		pressedText: '#1f6fb2', // a pressed preset's letters, on white (style.css .presets)
		buttonInk: '#0f5c32', // 降参's words and icon, on white (style.css .santa-button)
		buttonHover: '#e3f2e8', // 降参, white, under the ray
		buttonPressed: '#c3e3cd', // and pressed
		retry: '#33734f', // 再挑戦, a quiet Christmas green, its words white (style.css .santa-retry)
		retryHover: '#3b805a',
		retryPressed: '#285c3f',
		viewFrame: '#8a919d', // the view switch's gray (style.css .view-presets)
		viewText: '#16191e',
		hover: 'rgb(255 255 255 / 0.10)', // under the ray: VR has no cursor, so this shows where it points
	};

}

// Lays the panel out for its state and, given a context, draws it. Returns its height (CSS px)
// and where each item is.
export function paintPanel( ctx: CanvasRenderingContext2D, content: PanelContent, state: PanelState, draw = true ) {

	const c = colors();
	const hits: PanelHit[] = [];
	const W = PANEL_WIDTH, inner = W - 2 * PAD;
	const font = ( px: number, bold = false ) => `${ bold ? 'bold ' : '' }${ px }px ${ FONT_FAMILY }`;
	const ops: Array<() => void> = [];
	const paint = ( op: () => void ) => draw && ops.push( op );
	const rect = ( x: number, y: number, w: number, h: number, r: number, fill: string ) => paint( () => {

		ctx.fillStyle = fill;
		ctx.beginPath();
		ctx.roundRect( x, y, w, h, r );
		ctx.fill();

	} );
	// (The positions are passed in, not read in the drawing: `y` moves on as the layout goes.)
	const frame = ( x: number, y: number, w: number, h: number, r: number ) => paint( () => {

		ctx.strokeStyle = c.line;
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.roundRect( x + 0.5, y + 0.5, w - 1, h - 1, r );
		ctx.stroke();

	} );
	// 20 px across; `symbol`: one of Material Symbols.
	const icon = ( paths: string[], x: number, y: number, color: string, symbol = false ) => paint( () => {

		ctx.save();
		ctx.translate( x, y );
		if ( symbol ) {

			ctx.scale( 20 / 960, 20 / 960 );
			ctx.translate( 0, 960 );

		}

		ctx.fillStyle = color;
		for ( const d of paths ) ctx.fill( new Path2D( d ) );
		ctx.restore();

	} );
	const text = ( s: string, x: number, y: number, px: number, color: string, { bold = false, align = 'left' as CanvasTextAlign } = {} ) => paint( () => {

		ctx.font = font( px, bold );
		ctx.fillStyle = color;
		ctx.textAlign = align;
		ctx.textBaseline = 'middle';
		ctx.fillText( s, x, y );

	} );
	const hline = ( y: number, x0 = 0, x1 = W ) => paint( () => {

		ctx.fillStyle = c.line;
		ctx.fillRect( x0, y, x1 - x0, 1 );

	} );
	const hover = ( item: PanelItem, x: number, y: number, w: number, h: number, r: number ) => {

		hits.push( { item, x, y, w, h } );
		if ( state.hover === item ) rect( x, y, w, h, r, c.hover );

	};
	const wrap = ( s: string, px: number, width: number ) => {

		ctx.font = font( px );
		const lines: string[] = [];
		let line = '';
		for ( const ch of s ) {

			if ( line && ctx.measureText( line + ch ).width > width ) {

				lines.push( line );
				line = ch.trim() ? ch : '';

			} else line += ch;

		}

		if ( line ) lines.push( line );
		return lines;

	};

	let y = PAD;

	// The title, and the line under it from side to side (as the menu's title bar).
	text( content.title, PAD, y + 13, 18, c.text, { bold: true } );
	y += 26 + RULE;
	hline( y );
	y += 1 + RULE;

	// The snow's height: words only, no frame, so it doesn't look like something to press (the
	// user, 2026-12-09).
	{

		ctx.font = font( 14 );
		const label = '積雪 ';
		const lw = ctx.measureText( label ).width;
		const h = 24;
		text( label, PAD, y + h / 2, 14, c.text );
		text( `${ state.cm } cm`, PAD + lw, y + h / 2, 14, c.text, { bold: true } );
		y += h + 8;

	}

	// The presets.
	{

		const gap = 6, n = content.presets.length, w = ( inner - gap * ( n - 1 ) ) / n, h = 32;
		content.presets.forEach( ( cm, i ) => {

			const x = PAD + i * ( w + gap );
			const on = state.targetCm === cm;
			const item: PanelItem = `preset:${ cm }`;
			if ( on ) rect( x, y, w, h, 6, '#fff' );
			else frame( x, y, w, h, 6 );
			hover( item, x, y, w, h, 6 );
			text( `${ cm } cm`, x + w / 2, y + h / 2, 14, on ? c.pressedText : c.text, { bold: true, align: 'center' } );

		} );
		y += h;

	}

	y += RULE;
	hline( y, PAD, W - PAD );
	y += 1 + RULE;

	// The view: one gray frame, the side last gone to white.
	{

		const h = 32, w = inner / 2;
		rect( PAD, y, inner, h, 8, c.viewFrame );
		( [ 'above', 'street' ] as const ).forEach( ( view, i ) => {

			const x = PAD + i * w;
			const on = state.view === view;
			if ( on ) rect( x, y, w, h, 8, '#fff' );
			hover( `view:${ view }`, x, y, w, h, 8 );
			text( VIEW_LABELS[ view ], x + w / 2, y + h / 2, 14, on ? c.pressedText : c.viewText, { bold: on, align: 'center' } );

		} );
		y += h;

	}

	// The radar and 降参（サンタの場所へ）, once he sits.
	if ( state.santa ) {

		y += RULE;
		hline( y, PAD, W - PAD );
		y += 1 + RULE;

		// The radar, as in the page's menu (src/ui/santa-radar.ts).
		const radar = state.radar, away = radar === null;
		{

			const r = RADAR_SIZE / 2, cx = PAD + r, cy = y + r;
			paint( () => drawRadar( ctx, cx, cy, r, radar, { line: c.line, text: c.text, background: c.panel } ) );
			const tx = PAD + RADAR_SIZE + 16;
			text( 'サンタレーダー', tx, cy - ( away ? 22 : 12 ), 14, c.muted );
			if ( away ) AWAY_WORDS.forEach( ( line, i ) => text( line, tx, cy + 1 + i * 22, 16, c.text ) );
			else text( radarWords( radar ), tx, cy + 12, 16, c.text );
			y += RADAR_SIZE + RULE;

		}

		// A button, not a row, so it stands apart from the radar: as wide as the view switch, its
		// corners, white with dark green words and icon (the user, 2026-12-09). On white the hover
		// and the press tint it green, as the white overlay would not show.
		const h = 32, x = PAD, w = inner;
		paint( () => ( ctx.globalAlpha = away ? AWAY_ALPHA : 1 ) );
		const fill = state.pressed === 'santa' ? c.buttonPressed : state.hover === 'santa' ? c.buttonHover : '#fff';
		rect( x, y, w, h, 8, fill );
		if ( ! away ) hits.push( { item: 'santa', x, y, w, h } );
		ctx.font = font( 14, true );
		const label = '降参（サンタの場所へ）';
		const lx = x + ( w - 20 - 8 - ctx.measureText( label ).width ) / 2;
		icon( content.santaIcon, lx, y + ( h - 20 ) / 2, c.buttonInk );
		text( label, lx + 28, y + h / 2, 14, c.buttonInk, { bold: true } );
		y += h + 8;

		// 再挑戦, the same shape in green (style.css .santa-retry).
		rect( x, y, w, h, 8, state.pressed === 'retry' ? c.retryPressed : state.hover === 'retry' ? c.retryHover : c.retry );
		if ( ! away ) hits.push( { item: 'retry', x, y, w, h } );
		const retry = '再挑戦する';
		const rx = x + ( w - 20 - 8 - ctx.measureText( retry ).width ) / 2;
		icon( content.retryIcon, rx, y + ( h - 20 ) / 2, '#fff', true );
		text( retry, rx + 28, y + h / 2, 14, '#fff', { bold: true } );
		paint( () => ( ctx.globalAlpha = 1 ) );
		y += h;

	}

	// How to move, and the credits: each a row that opens and folds.
	for ( const fold of [ 'howto', 'credits' ] as const ) {

		y += RULE;
		hline( y, PAD, W - PAD );
		y += 1 + RULE;
		const h = 36, open = state.open === fold;
		hover( `fold:${ fold }`, PAD - 8, y, inner + 16, h, 6 );
		text( FOLD_LABELS[ fold ], PAD, y + h / 2, 16, c.text );
		text( open ? '▾' : '▸', W - PAD, y + h / 2, 16, c.muted, { align: 'right' } );
		y += h;
		if ( ! open ) continue;
		const lines = fold === 'howto'
			? content.howto
			: content.credits.flatMap( s => wrap( s, 13, inner ) );
		const px = fold === 'howto' ? 14 : 13, lh = fold === 'howto' ? 24 : 20;
		y += 4;
		for ( const line of lines ) {

			text( line, PAD, y + lh / 2, px, fold === 'howto' ? c.text : c.muted );
			y += lh;

		}

	}

	y = Math.min( y + PAD, PANEL_MAX_HEIGHT );

	if ( draw ) {

		ctx.save();
		ctx.setTransform( SCALE, 0, 0, SCALE, 0, 0 );
		ctx.clearRect( 0, 0, W, PANEL_MAX_HEIGHT );
		ctx.fillStyle = c.panel;
		ctx.beginPath();
		ctx.roundRect( 0, 0, W, y, 12 );
		ctx.fill();
		for ( const op of ops ) op();
		ctx.restore();

	}

	return { height: y, hits };

}

// The item at a point on the panel (CSS px from its top left), if any.
export function itemAt( hits: PanelHit[], x: number, y: number ) {

	return hits.find( h => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h )?.item ?? null;

}
