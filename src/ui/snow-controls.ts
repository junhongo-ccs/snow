import { DEPTH_PRESETS_CM, MAX_DEPTH_CM, type Scenario } from '../domain/snow/scenario-store';
import { createChoiceGroup } from './choice-group';

// The menu's snow controls (M02): the height's slider and presets, 雪を降らせる and 仮想除雪, each
// 切 / 入. They say what was chosen through the callbacks and show the scenario they are given; the
// page (main.ts) wires them to the scenario store, the Storybook stories to their args.

const OFF_ON = [ { value: false, label: '切' }, { value: true, label: '入' } ];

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
	const fall = createChoiceGroup( $( '#fall-presets' ), OFF_ON, onSnowing );
	const clearance = createChoiceGroup( $( '#clear-presets' ), OFF_ON, onClearance );

	return {
		// Show a scenario: the slider and the pressed buttons.
		show( s: Scenario ) {

			slider.value = String( s.snowDepthCm );
			slider.setAttribute( 'aria-valuetext', `${ s.snowDepthCm } cm` );
			depth.setPressed( s.snowDepthCm );
			fall.setPressed( s.snowing );
			clearance.setPressed( s.clearance );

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
