// The credits: on a PC a line at the bottom right of the screen; on a phone they took three lines
// over the view, so there they go into the menu, folded under 出典 at its end (2026-12-08). One
// copy of them, in index.html's footer, moved here: the two places can't come to say different
// things. Shared by the page (main.ts) and the Storybook stories.

export function foldCreditsIntoMenu( root: ParentNode = document ) {

	const credits = root.querySelector( '#attribution' );
	const fold = root.querySelector( '#menu-credits' );
	if ( credits && fold ) fold.append( credits );

}
