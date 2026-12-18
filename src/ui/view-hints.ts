// How to move, under 操作方法 in the menu: for a PC or a phone, from above or on the street, one
// operation a line, "what you do：what happens" (2026-12-08). Shared by the page (main.ts) and the
// Storybook stories.

export type ViewKind = 'above' | 'street';

// The switch's words: where the user goes, as an elevator, the same as in VR. Not "上空から見る":
// the user is someone in the town going up and down, not a camera placed to look (the user,
// 2026-12-09: "見る　で、ぼくのオントロジーとあなたのオントロジーが違う").
export const VIEW_LABELS: Record<ViewKind, string> = { above: '上空へ', street: '下りる' };
// Where the user is, in 操作方法's label.
const PLACE_LABELS: Record<ViewKind, string> = { above: '上空', street: '地上' };

type HowTo = readonly ( readonly [ string, string ] )[];

export const VIEW_HINTS: Record<'pc' | 'touch', Record<ViewKind, HowTo>> = {
	pc: {
		above: [ [ '左ドラッグ', '動かす' ], [ '右ドラッグ', '回す・傾ける' ], [ 'ホイール', '近づく' ], [ 'W A S D（矢印キー）', '進む' ], [ 'Shift', '速く進む' ] ],
		street: [ [ 'ドラッグ', '見回す' ], [ 'W A S D（矢印キー）', '歩く' ], [ 'Shift', '速く歩く' ], [ '地面をクリック', 'そこへ移動' ] ],
	},
	touch: {
		above: [ [ '1本指', '回す' ], [ '2本指', '動かす' ], [ 'ピンチ', '近づく' ] ],
		street: [ [ '左半分でスティックを動かす', '歩く' ], [ '右半分をドラッグ', '見回す' ], [ '地面をタップ', 'そこへ移動' ] ],
	},
};

// 操作方法 for this device and view: the label names the view, the list says what to do in it. On a
// PC the two views move differently, and the label shows which one is meant.
export function showHowTo( ui: 'pc' | 'touch', view: ViewKind, root: ParentNode = document ) {

	root.querySelector( '#howto-view' )!.textContent = PLACE_LABELS[ view ];
	root.querySelector( '#view-hint' )!.replaceChildren( ...VIEW_HINTS[ ui ][ view ].map( ( [ how, what ] ) => {

		const item = document.createElement( 'li' );
		item.textContent = `${ how }：${ what }`;
		return item;

	} ) );

}
