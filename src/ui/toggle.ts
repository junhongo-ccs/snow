// An off / on switch: its label on the left, the switch on the right, and the whole row pressed to
// flip it (style.css: .toggle-row). 雪を降らせる and 仮想除雪 (index.html). Shared by the page and
// the Storybook stories.

export function createToggle( button: HTMLButtonElement, onChange: ( on: boolean ) => void ) {

	const isOn = () => button.getAttribute( 'aria-checked' ) === 'true';
	button.addEventListener( 'click', () => onChange( ! isOn() ) );

	return {
		// Show the state: what the caller holds, after onChange or from elsewhere (the URL, VR's X).
		setOn( on: boolean ) {

			button.setAttribute( 'aria-checked', String( on ) );

		},
		setDisabled( on: boolean ) {

			button.disabled = on;

		},
	};

}
