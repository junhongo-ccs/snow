// What to read while the first load runs, in its window (index.html #loading), as games do: how to
// move, then how to find Santa, one card at a time, turning by themselves (the user, 2026-12-16:
// "操作 と ヒント 以上"). Shared by the page (main.ts, loading-bar.ts) and the Storybook stories.

export type TipsDevice = 'pc' | 'touch' | 'vr';

// 操作方法, in short: what it takes to get going. The whole is in the menu (view-hints.ts) and, in
// VR, on the hand's panel.
const CONTROLS: Record<TipsDevice, readonly string[]> = {
	pc: [ '左ドラッグ：動かす', '右ドラッグ：回す・傾ける', 'ホイール：近づく', 'W A S D（矢印キー）：進む', '「地上へ」ボタン：街を歩く' ],
	touch: [ '1本指：回す', '2本指：動かす', 'ピンチ：近づく', '「地上へ」ボタン：街を歩く' ],
	vr: [ '左スティック：歩く', '右スティック：向きを変える・浮く・沈む', '右トリガー：操作盤を押す', 'A / B：雪を増やす / 減らす' ],
};

// Spoken to the reader, in ですます, unlike the controls' short notes (the user, 2026-12-16).
const santaHints = ( radarPlace: string ) => [
	'サンタは必ず屋上のへりに座っています',
	`${ radarPlace }のサンタレーダーで、方向と距離がわかります`,
	'上空から探してみましょう',
	'雪を積もらせると、赤い服が目立ちます',
];

const HALF = 0.5; // of the load: the first card turns here
const LEAST_SHOWN = 4; // s: long enough to read, though the share loaded can jump past the half at once
const MOST_SHOWN = 8; // s: then the next, however slow the load; after the last, the first again

export function fillLoadingTips( device: TipsDevice, root: ParentNode = document ) {

	const fill = ( sel: string, lines: readonly string[] ) => {

		root.querySelector( sel )!.replaceChildren( ...lines.map( line => {

			const item = document.createElement( 'li' );
			item.textContent = line;
			return item;

		} ) );

	};

	fill( '#tip-controls', CONTROLS[ device ] );
	fill( '#tip-santa', santaHints( device === 'vr' ? '左手の操作盤' : 'メニュー' ) );

}

export function createLoadingTips( element: HTMLElement ) {

	const cards = [ ...element.querySelectorAll<HTMLElement>( '.loading-tip' ) ];
	const dots = [ ...element.querySelectorAll<HTMLElement>( '.loading-dots > span' ) ];
	let current = 0;
	let turned = false;
	// By the clock, not the frames' dt: that is capped (main.ts), and frames are long while loading.
	let shownAt = performance.now();

	function show( index: number ) {

		current = index;
		shownAt = performance.now();
		cards.forEach( ( card, i ) => card.classList.toggle( 'current', i === index ) );
		dots.forEach( ( dot, i ) => dot.classList.toggle( 'current', i === index ) );

	}

	// Now and then, with the share loaded (0..1).
	function update( progress: number ) {

		const shownFor = ( performance.now() - shownAt ) / 1000;
		const halfway = ! turned && progress >= HALF && shownFor >= LEAST_SHOWN;
		if ( ! halfway && shownFor < MOST_SHOWN ) return;
		turned = true;
		show( ( current + 1 ) % cards.length );

	}

	return { update, show };

}
