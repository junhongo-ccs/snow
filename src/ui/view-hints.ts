// How to move, under the view's switch: for a PC or a phone, from above or on the street. Shared by
// the page (main.ts) and the Storybook stories.

export const VIEW_HINTS = {
	pc: {
		above: '左ドラッグで回す・右ドラッグで動かす・ホイールで近づく',
		street: 'ドラッグで見回す・W A S D（矢印キー）で歩く、Shift で速く・地面をクリックでそこへ移動',
	},
	touch: {
		above: '1本指で回す・2本指で動かす・ピンチで近づく',
		street: '左半分：押したまま動かして歩く・右半分：ドラッグで見回す・地面をタップでそこへ移動',
	},
} as const;

export type ViewKind = 'above' | 'street';
