// What Santa says when he is pressed (the user's words, 2026-12-17). One thing at each place he
// sits, however often he is pressed there: pressed again and again, he gave them all away (the
// user). Where he is first found on a visit it is always FIRST; from then on, each time he has
// moved, the others in a random order, none again until all have been said.
//
// A line break where it reads well: 10 characters a line at most, so that the bubble fits across
// an upright phone (santa-greeting.ts).

const FIRST = 'メリークリスマス！';
const OTHERS = [
	'おや、見つかった！',
	'ここならバレないと\n思ったのに',
	'しーっ、内緒だよ',
	'こんなところまで、\nごくろうさん',
	'トナカイは\n地下に停めたよ',
	'マルキューで\n赤い服を探したんだ',
	'スタバで名前を\nサンタって書かれたよ',
	'ハチ公で\n待ち合わせなんだ',
	'ハチ公、\nまだ待ってるかな',
	'渋谷駅の出口が\nわからない',
	'道玄坂、そりで\n下ったら楽しそう',
	'センター街が\n静かすぎる',
	'スクランブル交差点、\n誰もいないね',
	'渋谷って\n坂が多いんだね',
	'ここ、\n渋谷で合ってる？',
	'雪、ちょっと\n盛りすぎたかな',
	'渋谷で遭難するとはね',
	'煙突が\n見つからなくてね',
	'帰りは山手線に\nしようかな',
	'次は見つからないぞ',
	'今年もがんばったね',
	'高層マンションは\nいのちがけ',
];

// Gives what he says at `seat`: the same as last time if he hasn't moved since.
const MOVED = 1; // m across; the snow only lifts him, and his places are 40 m apart (santa.ts)

export function createSantaMessages( random: () => number = Math.random ) {

	let last: string | null = null;
	let saidAt = { x: Infinity, z: Infinity };
	let pile: string[] = [];

	function shuffled() {

		const cards = [ ...OTHERS ];
		for ( let i = cards.length - 1; i > 0; i -- ) {

			const j = Math.floor( random() * ( i + 1 ) );
			[ cards[ i ], cards[ j ] ] = [ cards[ j ], cards[ i ] ];

		}

		// Taken from the end: not the one just said, as a new round begins.
		if ( cards[ cards.length - 1 ] === last ) cards.unshift( cards.pop()! );
		return cards;

	}

	return function at( seat: { x: number, z: number } ): string {

		if ( last !== null && Math.hypot( seat.x - saidAt.x, seat.z - saidAt.z ) < MOVED ) return last;
		saidAt = { x: seat.x, z: seat.z };
		if ( last === null ) return last = FIRST;
		if ( pile.length === 0 ) pile = shuffled();
		return last = pile.pop()!;

	};

}
