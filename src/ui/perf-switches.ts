import { createChoiceGroup } from './choice-group';

// 重さを調べる's switches (M09): take PLATEAU or the snow out, or draw fewer pixels. Shared by the
// page (main.ts), which does what they say, and the Storybook stories, which only show them.

const SHOW_HIDE = [ { value: true, label: '出す' }, { value: false, label: '消す' } ];

export function createPerfSwitches( { onPlateau, onSnow, pixelRatio, onPixelRatio, root = document }: {
	onPlateau: ( shown: boolean ) => void,
	onSnow: ( shown: boolean ) => void,
	pixelRatio: number, // the screen's at opening (capped at 2): the choices go up to it
	onPixelRatio: ( ratio: number ) => void,
	root?: ParentNode,
} ) {

	const $ = ( sel: string ) => root.querySelector( sel ) as HTMLElement;
	// Each switch shows its choice at once, and starts at 出す / the screen's own ratio.
	function group<T>( sel: string, options: { value: T, label: string }[], initial: T, apply: ( value: T ) => void ) {

		const g = createChoiceGroup( $( sel ), options, value => {

			apply( value );
			g.setPressed( value );

		} );
		g.setPressed( initial );

	}

	group( '#perf-plateau', SHOW_HIDE, true, onPlateau );
	group( '#perf-snow', SHOW_HIDE, true, onSnow );
	const ratios = [ 1, 1.5, 2 ].filter( r => r <= pixelRatio );
	if ( ! ratios.includes( pixelRatio ) ) ratios.push( pixelRatio );
	group( '#perf-resolution', ratios.map( r => ( { value: r, label: `${ r }x` } ) ), pixelRatio, onPixelRatio );

}
