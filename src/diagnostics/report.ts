import type * as THREE from 'three';

// Part of M09: in development, post the page's figures to the dev server every few seconds, where
// they are printed (vite.config.ts). For measuring on a Quest, whose browser has no dev tools.

const INTERVAL = 3; // s

export function createReporter( figures: () => Record<string, unknown>, renderer: THREE.WebGLRenderer ) {

	let frames = 0;
	let elapsed = 0;
	let worst = 0;

	// Call once a frame with the frame's time.
	function frame( dt: number ) {

		if ( ! import.meta.env.DEV ) return;
		frames ++;
		elapsed += dt;
		worst = Math.max( worst, dt );
		if ( elapsed < INTERVAL ) return;

		const info = renderer.info.render;
		const body = JSON.stringify( {
			xr: renderer.xr.isPresenting,
			fps: Math.round( frames / elapsed * 10 ) / 10,
			worstFrameMs: Math.round( worst * 1000 ),
			calls: info.calls,
			triangles: info.triangles,
			...figures(),
		} );
		frames = 0;
		elapsed = 0;
		worst = 0;
		fetch( '/__metrics', { method: 'POST', body, keepalive: true } ).catch( () => {} );

	}

	return { frame };

}
