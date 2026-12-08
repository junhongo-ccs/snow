import { DEPTH_PRESETS_CM, MAX_DEPTH_CM, type Scenario } from '../domain/snow/scenario-store';
import { createChoiceGroup } from './choice-group';
import { createToggle } from './toggle';

// The menu's snow controls (M02): the height's slider and presets, and 雪を降らせる and 仮想除雪,
// each an off / on switch. They say what was chosen through the callbacks and show the scenario they are given; the
// page (main.ts) wires them to the scenario store, the Storybook stories to their args.

export function createSnowControls( { onDepth, onSnowing, onClearance, root = document }: {
	onDepth: ( cm: number ) => void,
	onSnowing: ( on: boolean ) => void,
	onClearance: ( on: boolean ) => void,
	root?: ParentNode, // where the menu's markup is (index.html)
} ) {

	const $ = ( sel: string ) => root.querySelector( sel ) as HTMLElement;
	const slider = $( '#snow-slider' ) as HTMLInputElement;
	slider.max = String( MAX_DEPTH_CM );
	slider.addEventListener( 'input', () => onDepth( Number( slider.value ) ) );
	const depth = createChoiceGroup( $( '#snow-presets' ), DEPTH_PRESETS_CM.map( cm => ( { value: cm, label: `${ cm } cm` } ) ), onDepth );
	const fall = createToggle( $( '#fall-toggle' ) as HTMLButtonElement, onSnowing );
	const clearance = createToggle( $( '#clear-toggle' ) as HTMLButtonElement, onClearance );
	// The slider's left side filled up to the thumb (style.css: --fill), as the browser's own did.
	const fill = ( cm: number ) => slider.style.setProperty( '--fill', `${ cm / MAX_DEPTH_CM * 100 }%` );
	slider.addEventListener( 'input', () => fill( Number( slider.value ) ) );

	return {
		// Show a scenario: the slider, the pressed buttons and the switches.
		show( s: Scenario ) {

			slider.value = String( s.snowDepthCm );
			slider.setAttribute( 'aria-valuetext', `${ s.snowDepthCm } cm` );
			fill( s.snowDepthCm );
			depth.setPressed( s.snowDepthCm );
			fall.setOn( s.snowing );
			clearance.setOn( s.clearance );

		},
		// The clearance can't be had ('lift' has no snow layer to cut).
		setClearanceDisabled( on: boolean ) {

			clearance.setDisabled( on );

		},
	};

}

// The height as shown beside the slider and beside ☰ (spec F06: on screen at all times).
export function showHeight( cm: number, root: ParentNode = document ) {

	const label = `${ Math.round( cm ) } cm`;
	( root.querySelector( '#snow-depth' ) as HTMLElement ).textContent = label;
	( root.querySelector( '#scenario-chip .depth' ) as HTMLElement ).textContent = label;

}
