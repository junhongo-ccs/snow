// Part of M07 CameraExperience: the floating stick for walking on the street on a phone, as in games
// and metaverse apps. From naisui-3d (main.ts, setupStick): the left half of the screen takes the
// thumb, the base comes to where it lands, and the way to walk is where the thumb has gone from
// there, any way round (the right half of the view turns it: street-view.ts). Let go, it stops, and
// the base goes back to wait, faint, at the bottom left.
//
// The zone is shown only on the street on a touch screen (style.css: body.in-street.touch-ui).

const RADIUS = 48; // px: how far the knob goes from the base's middle
const DEAD = 8; // px from the middle that don't walk

export type Stick = { readonly x: number, readonly y: number }; // the way: x to the right, y forward; a unit vector, or 0, 0 at rest

export function createTouchStick( zone: HTMLElement ): Stick {

	const base = zone.querySelector<HTMLElement>( '.stick-base' )!;
	const knob = zone.querySelector<HTMLElement>( '.stick-knob' )!;
	const way = { x: 0, y: 0 };
	let finger: number | null = null;
	let origin = { x: 0, y: 0 };

	function reset() {

		finger = null;
		way.x = way.y = 0;
		zone.classList.remove( 'active' );
		base.style.left = base.style.top = base.style.right = base.style.bottom = '';
		knob.style.transform = '';

	}

	zone.addEventListener( 'pointerdown', e => {

		if ( finger !== null ) return;
		finger = e.pointerId;
		origin = { x: e.clientX, y: e.clientY };
		// Keep the thumb's events while it is down, even if it slides out of the zone.
		try {

			zone.setPointerCapture( e.pointerId );

		} catch {}
		const r = zone.getBoundingClientRect();
		zone.classList.add( 'active' );
		base.style.left = `${ e.clientX - r.left }px`;
		base.style.top = `${ e.clientY - r.top }px`;
		base.style.right = base.style.bottom = 'auto';

	} );
	zone.addEventListener( 'pointermove', e => {

		if ( e.pointerId !== finger ) return;
		const dx = e.clientX - origin.x, dy = e.clientY - origin.y;
		const d = Math.hypot( dx, dy );
		const k = d > RADIUS ? RADIUS / d : 1;
		knob.style.transform = `translate(${ dx * k }px, ${ dy * k }px)`;
		way.x = d > DEAD ? dx / d : 0;
		way.y = d > DEAD ? - dy / d : 0;

	} );
	for ( const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) {

		zone.addEventListener( type, e => {

			if ( ( e as PointerEvent ).pointerId === finger ) reset();

		} );

	}

	zone.addEventListener( 'contextmenu', e => e.preventDefault() ); // a long press would open it

	return way;

}
