import type { Meta, StoryObj } from '@storybook/html';
import { ARG_TYPES, DEFAULT_ARGS, mountScreen, type ScreenArgs, type UI } from './mount';
import './story.css';

// Each part of the screen alone, where it sits on the page. The rest of the screen is hidden; the
// menu's parts are shown in the menu, with the rest of the menu hidden.

type PartArgs = ScreenArgs & { only?: string[], keep?: string[] };

const meta: Meta<PartArgs> = {
	title: 'パーツ',
	id: 'parts',
	args: DEFAULT_ARGS,
	argTypes: { ...ARG_TYPES, only: { table: { disable: true } }, keep: { table: { disable: true } } },
	render: ( { only, keep, ...args }, { globals } ) => mountScreen( args, globals.ui as UI, { only, keep } ),
};
export default meta;

type Story = StoryObj<PartArgs>;
const inMenu = ( ...keep: string[] ) => ( { only: [ '#panel' ], keep } );

export const MenuButton: Story = {
	name: '☰ と積雪の札',
	args: { menuOpen: false, only: [ '#menu-toggle', '#scenario-chip' ] },
};

export const Menu: Story = { name: 'メニュー全体', args: { only: [ '#panel', '#menu-toggle' ] } };

export const SnowHeight: Story = {
	name: '積雪の高さ',
	args: { ...inMenu( '.slider-head', '#snow-slider', '#snow-presets' ) },
};

export const FallAndClearance: Story = {
	name: '雪を降らせる・仮想除雪',
	args: { snowing: true, ...inMenu( '#fall-toggle', '#clear-toggle' ) },
};

export const ViewSwitch: Story = { name: '視点のスイッチ', args: { ...inMenu( '#view-presets' ) } };

export const SantaGiveUp: Story = { name: 'サンタレーダー・降参・再挑戦', args: { ...inMenu( '#view-presets', '.santa-radar', '#santa-button', '#santa-retry' ) } };

export const SantaAway: Story = { name: 'サンタレーダー（積雪10cm以下・サンタがいない）', args: { depth: 0, ...inMenu( '#snow-slider', '#snow-presets', '.santa-radar', '#santa-button', '#santa-retry' ) } };

export const HowTo: Story = { name: '操作方法', args: { ...inMenu( '.howto' ) } };

export const ViewSwitchDisabled: Story = {
	name: '視点のスイッチ（読み込み中で押せない）',
	args: { loading: 'progress', ...inMenu( '#view-presets' ) },
};

export const ErrorBox: Story = {
	name: 'エラーの欄',
	args: { error: '地形を読み込めませんでした（Failed to fetch）', ...inMenu( '#status-errors' ) },
};

export const LoadingProgress: Story = {
	name: '読み込みの窓（操作方法）',
	args: { menuOpen: false, loading: 'progress', progress: 40, only: [ '#loading' ] },
};

export const LoadingSanta: Story = {
	name: '読み込みの窓（サンタのヒント）',
	args: { menuOpen: false, loading: 'progress', progress: 70, tip: 'santa', only: [ '#loading' ] },
};

export const LoadingDone: Story = {
	name: '読み込みの窓（完了）',
	args: { menuOpen: false, loading: 'done', tip: 'santa', only: [ '#loading' ] },
};

export const LoadingMissing: Story = {
	name: '読み込みの窓（一部を読み込めなかった）',
	args: { menuOpen: false, loading: 'missing', only: [ '#loading' ] },
};

// The stick shows only with the phone's UI, so these use it whatever the toolbar says.
const renderTouch: Story[ 'render' ] = ( { only, keep, ...args } ) => mountScreen( args, 'touch', { only, keep } );

export const StickIdle: Story = {
	name: 'スティック（待っている・スマホ）',
	args: { menuOpen: false, view: 'street', only: [ '#stick-zone' ] },
	render: renderTouch,
};

export const StickPressed: Story = {
	name: 'スティック（押している・スマホ）',
	args: { menuOpen: false, view: 'street', stick: 'pressed', only: [ '#stick-zone' ] },
	render: renderTouch,
};

export const SoundOn: Story = { name: '画面の右下（音が出る。PC は出典も）', args: { menuOpen: false, only: [ '#corner' ] } };

export const SoundOff: Story = { name: '画面の右下（サンタをミュートした）', args: { menuOpen: false, muted: true, only: [ '#corner' ] } };

// On a phone the credits are in the menu, folded under 出典 (src/ui/credits.ts): shown open.
export const AttributionTouch: Story = {
	name: '出典（スマホ・メニューの中）',
	args: { ...inMenu( '#menu-credits' ) },
	render: ( { only, keep, ...args } ) => {

		const root = mountScreen( args, 'touch', { only, keep } );
		root.querySelector<HTMLDetailsElement>( '#menu-credits' )!.open = true;
		return root;

	},
};
