// サンタレーダー, above 降参（サンタの場所へ）: in the page's menu (main.ts) and on the panel on the
// left hand in VR (src/xr/hand-panel-face.ts), drawn the same. The user in the middle facing up,
// Santa a red dot where he is across, RADAR_RANGE to the rim (farther, on the rim); beside it, how
// far he is in a straight line, up or down too. A dot near the middle with meters to go says he is
// above or below (the user, 2026-12-09). Without snow he is away (santa.ts): no dot, and a rumor in
// place of the meters.

import * as THREE from 'three';

export const RADAR_RANGE = 350; // m to the rim: Santa sits 20–350 m from the crossing (santa.ts)
const SANTA_RED = '#e53935';

// Santa from the user: the angle off the way the user faces (radians, clockwise seen from above, 0
// ahead), how far across (m: the dot), and how far in a straight line (m: the words).
export type Radar = { angle: number, across: number, distance: number };

const ahead = new THREE.Vector3();
const up = new THREE.Vector3();

// Santa's middle seen from an eye. The way it faces is where the view's top points on the ground:
// its forward, and its up when it looks straight down from above, the two added as both point there.
export function radarFrom( eye: THREE.Object3D, santa: THREE.Vector3 ): Radar {

	const e = eye.matrixWorld.elements;
	ahead.set( - e[ 8 ], 0, - e[ 10 ] ).add( up.set( e[ 4 ], 0, e[ 6 ] ) );
	const ex = e[ 12 ], ey = e[ 13 ], ez = e[ 14 ];
	const dx = santa.x - ex, dz = santa.z - ez;
	// Clockwise from ahead, with right = ahead × up = (−z, x).
	const angle = Math.atan2( dx * - ahead.z + dz * ahead.x, dx * ahead.x + dz * ahead.z );
	return { angle, across: Math.hypot( dx, dz ), distance: Math.hypot( dx, santa.y - ey, dz ) };

}

export const AWAY_WORDS = [ '雪が積もると、', '来るらしい' ]; // in two lines where one is too short

export function radarWords( radar: Radar | null ) {

	if ( ! radar ) return AWAY_WORDS.join( '' );
	return `サンタまで 約 ${ Math.round( radar.distance / 10 ) * 10 } m`;

}

// Draws the radar's circle of radius r around (cx, cy), in the context's units. Null: he
// is away.
export function drawRadar( ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, radar: Radar | null,
	colors: { line: string, text: string, background: string } ) {

	ctx.strokeStyle = colors.line;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.arc( cx, cy, r - 0.5, 0, Math.PI * 2 );
	ctx.moveTo( cx + r / 2, cy );
	ctx.arc( cx, cy, r / 2, 0, Math.PI * 2 );
	ctx.moveTo( cx, cy - r );
	ctx.lineTo( cx, cy + r );
	ctx.moveTo( cx - r, cy );
	ctx.lineTo( cx + r, cy );
	ctx.stroke();
	// Santa: red, as he is against the snow.
	if ( radar ) {

		const k = Math.min( radar.across / RADAR_RANGE, 1 ) * ( r - 5 );
		const sx = cx + Math.sin( radar.angle ) * k, sy = cy - Math.cos( radar.angle ) * k;
		ctx.fillStyle = 'rgb(229 57 53 / 0.3)';
		ctx.beginPath();
		ctx.arc( sx, sy, 8, 0, Math.PI * 2 );
		ctx.fill();
		ctx.fillStyle = SANTA_RED;
		ctx.beginPath();
		ctx.arc( sx, sy, 4, 0, Math.PI * 2 );
		ctx.fill();

	}

	// The user: a small arrow facing up, over him, so both show when he is right above or below.
	ctx.fillStyle = colors.text;
	ctx.strokeStyle = colors.background;
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo( cx, cy - 6 );
	ctx.lineTo( cx + 4.5, cy + 4 );
	ctx.lineTo( cx - 4.5, cy + 4 );
	ctx.closePath();
	ctx.stroke();
	ctx.fill();

}
