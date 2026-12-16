// Santa's sound, on and off, at the bottom right of the screen on a PC and a phone, so that the
// page can be played quietly at work (the user, 2026-12-16). The speaker shows the state now; what a
// press does is said beside it under a mouse or on keyboard focus (style.css: .mute-words), and to
// a screen reader. Shared by the page and the Storybook stories.

export function createMuteButton( button: HTMLButtonElement, onChange: ( muted: boolean ) => void ) {

	const words = button.querySelector( '.mute-words' )!;
	const isMuted = () => button.classList.contains( 'muted' );
	button.addEventListener( 'click', () => onChange( ! isMuted() ) );

	return {
		setMuted( muted: boolean ) {

			const text = muted ? 'サンタミュート解除' : 'サンタをミュートする';
			button.classList.toggle( 'muted', muted );
			button.setAttribute( 'aria-label', text );
			words.textContent = text;

		},
	};

}

// Kept in the browser, for the next visit to open as quiet as this one was left. Where the browser
// keeps nothing for the page, it holds until the page is closed.
const KEY = 'snow.santa-muted';

export function savedMuted() {

	try { return localStorage.getItem( KEY ) === '1'; } catch { return false; }

}

export function saveMuted( muted: boolean ) {

	try { localStorage.setItem( KEY, muted ? '1' : '0' ); } catch { /* not kept */ }

}
