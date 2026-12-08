import type { Meta, StoryObj } from '@storybook/html';
import { ARG_TYPES, DEFAULT_ARGS, mountScreen, type ScreenArgs, type UI } from './mount';
import './story.css';

// The whole screen, as it is at each moment: switch PC / スマホ in the toolbar's UI, and the screen
// size in its viewport (or see the three side by side in 見比べ).

const meta: Meta<ScreenArgs> = {
	title: '画面全体',
	id: 'screen',
	args: DEFAULT_ARGS,
	argTypes: ARG_TYPES,
	render: ( args, { globals } ) => mountScreen( args, globals.ui as UI ),
};
export default meta;

type Story = StoryObj<ScreenArgs>;

export const AboveMenuOpen: Story = { name: '上空・メニューを開いた' };

export const AboveMenuClosed: Story = { name: '上空・メニューを閉じた（☰ と積雪の札）', args: { menuOpen: false } };

export const StreetMenuClosed: Story = {
	name: '地上・メニューを閉じた（スマホではスティック）',
	args: { menuOpen: false, view: 'street' },
};

export const Loading: Story = { name: '読み込み中', args: { menuOpen: false, loading: 'progress', progress: 40 } };

export const LoadError: Story = {
	name: '読み込めなかったとき',
	args: { error: '地形を読み込めませんでした（Failed to fetch）' }, // as city-data-adapter.ts writes it
};
