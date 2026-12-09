import type { Meta, StoryObj } from '@storybook/html';
import { ARG_TYPES, DEFAULT_ARGS, mountScreen, type ScreenArgs, type UI } from './mount';
import { CARD_PX, drawCard } from '../xr/xr-snow-control';
import { SNOWFALL_LABELS, snowfallIntensity } from '../domain/snow/scenario-store';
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
