// A row of buttons of which one is pressed: the snow's height presets, 雪を降らせる, 仮想除雪, the
// view's switch, and 重さを調べる's switches (style.css: .presets). Shared by the page (main.ts) and
// the Storybook stories (src/stories), so both show the same thing.

export type Choice<T> = { value: T, label: string };

export function createChoiceGroup<T>( container: HTMLElement, options: Choice<T>[], onSelect: ( value: T ) => void ) {

	const buttons = options.map( ( { value, label } ) => {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.textContent = label;
		button.addEventListener( 'click', () => onSelect( value ) );
		container.append( button );
		return { value, button };

	} );

	return {
		// Show which is pressed (none if no option has the value).
		setPressed( value: T ) {

			for ( const b of buttons ) b.button.setAttribute( 'aria-pressed', String( b.value === value ) );

		},
		setDisabled( on: boolean ) {

			for ( const b of buttons ) b.button.disabled = on;

		},
	};

}

export type ChoiceGroup<T> = ReturnType<typeof createChoiceGroup<T>>;
