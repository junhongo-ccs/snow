import type { Meta, StoryObj } from '@storybook/html';
import './story.css';

// One screen on a PC and on a phone held either way, side by side. Each frame opens the story at the
// device's real size (iframe.html), so the layout's width breaks and fixed parts come out as on the
// device; then it is scaled down to fit.

const FRAMES = [
	{ label: 'PC 1280×800', width: 1280, height: 800, ui: 'pc' },
	{ label: 'スマホ横 844×390', width: 844, height: 390, ui: 'touch' },
	{ label: 'スマホ縦 390×844', width: 390, height: 844, ui: 'touch' },
] as const;

const SCREENS = {
	'上空・メニューを開いた': 'screen--above-menu-open',
	'上空・メニューを閉じた': 'screen--above-menu-closed',
	'地上・メニューを閉じた': 'screen--street-menu-closed',
	'読み込み中': 'screen--loading',
	'読み込めなかったとき': 'screen--load-error',
} as const;

type CompareArgs = { screen: keyof typeof SCREENS, scale: number };

function render( { screen, scale }: CompareArgs ) {

	const root = document.createElement( 'div' );
	root.className = 'story-compare';
	for ( const f of FRAMES ) {

		const figure = document.createElement( 'figure' );
		const caption = document.createElement( 'figcaption' );
		caption.textContent = f.label;
		const box = document.createElement( 'div' );
		box.className = 'frame';
		box.style.width = `${ f.width * scale }px`;
		box.style.height = `${ f.height * scale }px`;
		const iframe = document.createElement( 'iframe' );
		iframe.title = `${ f.label }：${ screen }`;
		iframe.src = `iframe.html?id=${ SCREENS[ screen ] }&viewMode=story&globals=ui:${ f.ui }`;
		iframe.width = String( f.width );
		iframe.height = String( f.height );
		iframe.style.transform = `scale(${ scale })`;
		box.append( iframe );
		figure.append( caption, box );
		root.append( figure );

	}

	return root;

}

const meta: Meta<CompareArgs> = {
	title: '見比べ',
	id: 'compare',
	args: { screen: '上空・メニューを開いた', scale: 0.5 },
	argTypes: {
		screen: { name: '画面', control: 'select', options: Object.keys( SCREENS ) },
		scale: { name: '縮小', control: { type: 'range', min: 0.3, max: 1, step: 0.05 } },
	},
	render,
};
export default meta;

export const PcAndPhone: StoryObj<CompareArgs> = { name: 'PC とスマホ' };

export const PcAndPhoneMenuClosed: StoryObj<CompareArgs> = {
	name: 'PC とスマホ（地上・メニューを閉じた）',
	args: { screen: '地上・メニューを閉じた' },
};
