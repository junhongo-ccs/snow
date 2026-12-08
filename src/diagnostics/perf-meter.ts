import type * as THREE from 'three';

// Part of M09: how heavy the page is, on the screen, for a phone (no dev tools) or anyone. The menu's
// 重さを調べる section shows it, with switches that take PLATEAU or the snow out, or draw fewer
// pixels (main.ts).
//
// The frame's JavaScript is timed in parts: the tiles (loading and choosing what to show, PLATEAU and
// the ground), the snow (its layers, slabs, walls and flakes following the view), handing the scene
// to the GPU (renderer.render), and the rest (walking and standing on the snow, the labels). The
// GPU's own drawing is not timed: it runs after. So if the parts add up to much less than a frame,
// what holds the frame back is the GPU.

const INTERVAL = 0.5; // s between updates of the figures

export type FrameParts = { tiles: number, snow: number, render: number, other: number }; // ms

export function createPerfMeter( element: HTMLElement, renderer: THREE.WebGLRenderer, memoryMB: () => number ) {

	let frames = 0;
	let elapsed = 0;
	let worst = 0;
	const sum: FrameParts = { tiles: 0, snow: 0, render: 0, other: 0 };

	const ms = ( v: number ) => ( v < 10 ? v.toFixed( 1 ) : Math.round( v ).toString() );
	const count = ( n: number ) => ( n >= 1e4 ? `${ Math.round( n / 1e4 ) }万` : String( n ) );

	// Once a frame, after rendering: the frame's time (s) and its parts' (ms).
	function frame( dt: number, parts: FrameParts ) {

		frames ++;
		elapsed += dt;
		worst = Math.max( worst, dt );
		sum.tiles += parts.tiles;
		sum.snow += parts.snow;
		sum.render += parts.render;
		sum.other += parts.other;
		if ( elapsed < INTERVAL ) return;

		// Only while the section is open: writing to a closed one would still cost layout now and then.
		if ( element.offsetParent !== null ) {

			const info = renderer.info.render;
			const tiles = sum.tiles / frames, snow = sum.snow / frames, render = sum.render / frames, other = sum.other / frames;
			const js = tiles + snow + render + other;
			const frameMs = elapsed / frames * 1000;
			element.textContent = [
				`${ Math.round( frames / elapsed ) } fps（1フレーム ${ ms( frameMs ) } ms・最も遅い ${ ms( worst * 1000 ) } ms）`,
				`JS の処理 ${ ms( js ) } ms：タイル ${ ms( tiles ) }・雪 ${ ms( snow ) }・描画の指示 ${ ms( render ) }・その他 ${ ms( other ) }`,
				`描く回数 ${ info.calls }・三角形 ${ count( info.triangles ) }・メモリ ${ memoryMB() } MB`,
				js < frameMs * 0.5 ? '→ JS は軽い。遅いなら GPU（描く側）が重い' : '→ JS が1フレームの半分以上を使っている',
			].join( '\n' );

		}

		frames = 0;
		elapsed = 0;
		worst = 0;
		sum.tiles = sum.snow = sum.render = sum.other = 0;

	}

	return { frame };

}
