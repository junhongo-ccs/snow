// How to move, under 操作方法 in the menu: for a PC or a phone, from above or on the street, one
// operation a line, "what you do：what happens" (2026-12-08). Shared by the page (main.ts) and the
// Storybook stories.

export type ViewKind = 'above' | 'street';

// The view's names, on its switch and in 操作方法's label.
export const VIEW_LABELS: Record<ViewKind, string> = { above: '上空から見る', street: '地上から見る' };

type HowTo = readonly ( readonly [ string, string ] )[];

export const VIEW_HINTS: Record<'pc' | 'touch', Record<ViewKind, HowTo>> = {
	pc: {
		above: [ [ '左ドラッグ', '動かす' ], [ '右ドラッグ', '回す・傾ける' ], [ 'ホイール', '近づく' ], [ 'W A S D（矢印キー）', '進む' ], [ 'Shift', '速く進む' ] ],
		street: [ [ 'ドラッグ', '見回す' ], [ 'W A S D（矢印キー）', '歩く' ], [ 'Shift', '速く歩く' ], [ '地面をクリック', 'そこへ移動' ] ],
	},
	touch: {
		above: [ [ '1本指', '回す' ], [ '2本指', '動かす' ], [ 'ピンチ', '近づく' ] ],
		street: [ [ '左半分を押したまま動かす', '歩く' ], [ '右半分をドラッグ', '見回す' ], [ '地面をタップ', 'そこへ移動' ] ],
	},
};

// 操作方法 for this device and view: the label names the view, the list says what to do in it. On a
// PC the two views move differently, and the label shows which one is meant.
export function showHowTo( ui: 'pc' | 'touch', view: ViewKind, root: ParentNode = document ) {

	root.querySelector( '#howto-view' )!.textContent = VIEW_LABELS[ view ];
	root.querySelector( '#view-hint' )!.replaceChildren( ...VIEW_HINTS[ ui ][ view ].map( ( [ how, what ] ) => {

		const item = document.createElement( 'li' );
		item.textContent = `${ how }：${ what }`;
		return item;

	} ) );

}
