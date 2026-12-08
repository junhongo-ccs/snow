// The menu: a drawer from the left, opened and closed with ☰ (style.css: body.menu-open), on a PC
// and a phone. Esc closes it. Closed, the drawer is inert, out of the tab order. Shared by the page
// (main.ts) and the Storybook stories.

export function createMenu( { panel, button }: { panel: HTMLElement, button: HTMLButtonElement } ) {

	const isOpen = () => document.body.classList.contains( 'menu-open' );

	function setOpen( open: boolean ) {

		document.body.classList.toggle( 'menu-open', open );
		panel.inert = ! open;
		button.setAttribute( 'aria-expanded', String( open ) );
		button.setAttribute( 'aria-label', open ? 'メニューを閉じる' : 'メニューを開く' );

	}

	button.addEventListener( 'click', () => setOpen( ! isOpen() ) );
	window.addEventListener( 'keydown', e => {

		if ( e.code !== 'Escape' || ! isOpen() ) return;
		setOpen( false );
		button.focus();

	} );

	return { setOpen, get open() { return isOpen(); } };

}
