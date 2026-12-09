import type { Meta, StoryObj } from '@storybook/html';
import { ARG_TYPES, DEFAULT_ARGS, mountScreen, type ScreenArgs, type UI } from './mount';
import { CARD_PX, drawCard } from '../xr/xr-snow-control';
import { DEPTH_PRESETS_CM, SNOWFALL_LABELS, snowfallIntensity } from '../domain/snow/scenario-store';
import { PANEL_PX, SCALE, paintPanel, panelContent, type PanelFold, type PanelItem, type PanelView } from '../xr/hand-panel-face';
import pageHtml from 'virtual:page-html';
import standingImage from './backdrops/street.jpg';
import './story.css';

// VR's UI: what the Quest's browser shows before entering (ENTER VR, and VR's controls in the
// menu), and the card over the left hand inside VR, drawn by the same code as in the headset.

const meta: Meta = { title: 'VR', id: 'vr' };
export default meta;

// ── before entering: the page in the Quest's browser

// (Each story's name is written on it: Storybook reads the names without running the file.)
const screen = ( args: Partial<ScreenArgs> & { only?: string[], keep?: string[] } ): StoryObj => ( {
	args: { ...DEFAULT_ARGS, headset: true, ...args },
	argTypes: { ...ARG_TYPES, only: { table: { disable: true } }, keep: { table: { disable: true } } },
	render: ( { only, keep, ...rest }, { globals } ) => mountScreen( rest as ScreenArgs, globals.ui as UI, { only, keep } ),
} );

export const QuestScreen: StoryObj = {
	name: 'Quest のブラウザ・メニューを閉じた（ENTER VR）',
	...screen( { menuOpen: false } ),
};

export const QuestMenu: StoryObj = { name: 'Quest のブラウザ・メニューを開いた', ...screen( {} ) };

export const EnterVRButton: StoryObj = {
	name: 'ENTER VR ボタン',
	...screen( { menuOpen: false, only: [ '#VRButton' ] } ),
};

export const VRControls: StoryObj = {
	name: 'メニューの操作方法（VR の中では）',
	...screen( { only: [ '#panel' ], keep: [ '.howto' ] } ),
};

// ── inside VR: the panel on the left hand (hand-panel-face.ts), pointed at with the right hand

type PanelArgs = {
	depth: number, santa: boolean, view: PanelView | 'none', open: PanelFold | 'none',
	hover: PanelItem | 'none', pressed: boolean, scale: number,
	radar: boolean, radarAngle: number, radarAcross: number, radarAbove: number,
};
const PANEL_ITEMS: PanelItem[] = [
	'preset:0', 'preset:50', 'preset:150', 'preset:300', 'view:above', 'view:street', 'santa', 'fold:howto', 'fold:credits',
];
const page = new DOMParser().parseFromString( pageHtml, 'text/html' );

export const HandPanel: StoryObj<PanelArgs> = {
	name: '左手の操作盤（VR の中）',
	args: { depth: 150, santa: true, view: 'street', open: 'none', hover: 'none', pressed: false, scale: 0.5, radar: true, radarAngle: 40, radarAcross: 120, radarAbove: 30 },
	argTypes: {
		depth: { name: '積雪の高さ (cm)', control: { type: 'range', min: 0, max: 300, step: 10 } },
		santa: { name: 'サンタが座った', control: 'boolean' },
		view: { name: '視点（最後に押した方）', control: 'inline-radio', options: [ 'above', 'street', 'none' ] },
		open: { name: '開いている欄', control: 'inline-radio', options: [ 'none', 'howto', 'credits' ] },
		hover: { name: '光線が指している所', control: 'select', options: [ 'none', ...PANEL_ITEMS ] },
		pressed: { name: '右トリガーを引いている', control: 'boolean' },
		scale: { name: '縮小', control: { type: 'range', min: 0.3, max: 1, step: 0.05 } },
		radar: { name: 'サンタレーダー（案）', control: 'boolean' },
		radarAngle: { name: 'サンタの向き（°、右回り、0 が正面）', control: { type: 'range', min: - 180, max: 180, step: 5 } },
		radarAcross: { name: 'サンタまで、地図の上で (m)', control: { type: 'range', min: 0, max: 400, step: 5 } },
		radarAbove: { name: 'サンタの高さ、自分から (m、下はマイナス)', control: { type: 'range', min: - 200, max: 200, step: 5 } },
	},
	render: ( { depth, santa, view, open, hover, pressed, scale, radar, radarAngle, radarAcross, radarAbove } ) => {

		const root = document.createElement( 'div' );
		root.className = 'story-screen story-vr-card';
		const backdrop = document.createElement( 'div' );
		backdrop.className = 'story-backdrop';
		backdrop.style.backgroundImage = `url(${ standingImage })`;
		const canvas = document.createElement( 'canvas' );
		canvas.width = PANEL_PX.width;
		canvas.height = PANEL_PX.height;
		const ctx = canvas.getContext( '2d' )!;
		const h = hover === 'none' ? null : hover;
		const { height } = paintPanel( ctx, panelContent( page, DEPTH_PRESETS_CM ), {
			cm: depth, targetCm: depth, view: view === 'none' ? null : view, santa,
			open: open === 'none' ? null : open, hover: h, pressed: pressed ? h : null,
			radar: radar ? { angle: radarAngle * Math.PI / 180, across: radarAcross, distance: Math.hypot( radarAcross, radarAbove ) } : null,
		} );
		// Only the panel's own height, as the headset shows it.
		const shown = document.createElement( 'canvas' );
		shown.width = PANEL_PX.width;
		shown.height = Math.ceil( height * SCALE );
		shown.getContext( '2d' )!.drawImage( canvas, 0, 0 );
		shown.style.width = `${ shown.width * scale }px`;
		root.append( backdrop, shown );
		return root;

	},
};

// ── inside VR: the card over the left hand

type CardArgs = { depth: number, snowing: boolean, clearance: boolean, fps: number, scale: number };

export const HandCard: StoryObj<CardArgs> = {
	name: '左手の札（VR の中）',
	args: { depth: 150, snowing: true, clearance: false, fps: 72, scale: 0.5 },
	argTypes: {
		depth: { name: '積雪の高さ (cm)', control: { type: 'range', min: 0, max: 300, step: 10 } },
		snowing: { name: '雪を降らせる', control: 'boolean' },
		clearance: { name: '仮想除雪', control: 'boolean' },
		fps: { name: 'fps', control: { type: 'range', min: 0, max: 90, step: 1 } },
		scale: { name: '縮小', control: { type: 'range', min: 0.3, max: 1, step: 0.05 } },
	},
	render: ( { depth, snowing, clearance, fps, scale } ) => {

		const root = document.createElement( 'div' );
		root.className = 'story-screen story-vr-card';
		const backdrop = document.createElement( 'div' );
		backdrop.className = 'story-backdrop';
		backdrop.style.backgroundImage = `url(${ standingImage })`;
		const canvas = document.createElement( 'canvas' );
		canvas.width = CARD_PX.width;
		canvas.height = CARD_PX.height;
		canvas.style.width = `${ CARD_PX.width * scale }px`;
		const fall = SNOWFALL_LABELS[ snowfallIntensity( { snowDepthCm: depth, snowing, clearance } ) ];
		drawCard( canvas.getContext( '2d' )!, { cm: depth, fall, clearance, fps } );
		root.append( backdrop, canvas );
		return root;

	},
};
