// The first load, as a window over the page (spec F01: say how loading goes), with how to move and
// how to find Santa to read meanwhile (src/ui/loading-tips.ts). It shows from opening until
// everything first settles, says "読み込み完了", and fades away; `onDone` runs as it says so (the
// page unlocks the view, which stays put while the first tiles come in). Nothing under it can be
// pressed until then (the user, 2026-12-16).
//
// Only the first load: after that, what loads as the view moves goes unannounced. naisui-3d found
// a notice for every small load more of a strain than a help (its loading.ts).
// The share loaded can fall as the view brings in new tiles; the bar never goes back.
// When some of it could not be loaded for good (failed past the retries, or no memory left), it
// says so in place of "読み込み完了", rather than claim all is in over holes (2026-12-11).

import { createLoadingTips } from '../ui/loading-tips';

const SETTLED_FOR = 0.5; // s of nothing loading before it counts as done: queues can run dry for a
// moment between one batch of tiles and the next
const DONE_SHOWN = 1.2; // s that "読み込み完了" stays before fading
const MISSING_SHOWN = 5; // s that "一部の…を読み込めませんでした" stays: longer, to be read

export function createLoadingBar( element: HTMLElement, onDone: () => void ) {

	const label = element.querySelector<HTMLElement>( '.loading-label' )!;
	const track = element.querySelector<HTMLElement>( '.loading-track' )!;
	const fill = element.querySelector<HTMLElement>( '.loading-fill' )!;
	const note = element.querySelector<HTMLElement>( '.loading-note' )!;
	const tips = createLoadingTips( element );
	let shown = 0; // the share shown, 0..1, never lower than before
	let settledFor = 0;
	let done = false;
	let sinceDone = 0;
	let doneShown = DONE_SHOWN;

	// Each frame, with the share loaded (0..1), whether nothing is loading, and what has holes for
	// good (建物, 地形…; empty when all is in).
	function update( dt: number, progress: number, settled: boolean, missing: string[] = [] ) {

		if ( done ) {

			sinceDone += dt;
			if ( sinceDone >= doneShown ) element.classList.add( 'gone' );
			return;

		}

		settledFor = settled ? settledFor + dt : 0;
		const finished = settledFor >= SETTLED_FOR;
		shown = finished ? 1 : Math.max( shown, Math.min( progress, 0.99 ) );
		const percent = Math.round( shown * 100 );
		fill.style.transform = `scaleX(${ shown })`;
		track.setAttribute( 'aria-valuenow', String( percent ) );
		label.textContent = ! finished ? `読み込み中 ${ percent }%`
			: missing.length > 0 ? `一部の${ missing.join( '・' ) }を読み込めませんでした` : '読み込み完了';
		note.hidden = finished;
		if ( ! finished ) tips.update( shown );
		else {

			element.classList.add( 'done' ); // lets presses through to the page (style.css)
			if ( missing.length > 0 ) {

				// Only the message, small: it stays a while, over a view that can be moved by now.
				element.classList.add( 'missing' );
				doneShown = MISSING_SHOWN;

			}

			done = true;
			onDone();

		}

	}

	return { update, showTip: tips.show, get done() { return done; } };

}
