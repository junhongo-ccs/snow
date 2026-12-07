// M02 ScenarioStore: the scenario in one place. The PC's slider and the Quest's buttons change it
// here (and only here: spec 3.2, the UI doesn't touch the drawing), and what draws it follows it:
// the snow (M03) takes the depth as its target and moves there smoothly.
//
// Only what is in use so far. The spec's other fields (camera mode, quality) come with their
// modules.

import { MAX_DEPTH } from './snow-surface';

export type SnowfallIntensity = 'off' | 'low' | 'medium' | 'high';
export const SNOWFALL_INTENSITIES: SnowfallIntensity[] = [ 'off', 'low', 'medium', 'high' ];
export const SNOWFALL_LABELS: Record<SnowfallIntensity, string> = { off: '切', low: '弱', medium: '中', high: '強' };

export type Scenario = {
	snowDepthCm: number, // the target depth, 0..300, whole centimeters
	snowfall: SnowfallIntensity, // falling snow, independent of the depth (spec F04)
	clearance: boolean, // the wide roadways cleared of snow, virtually (spec F05, M06)
};

export const MAX_DEPTH_CM = MAX_DEPTH * 100;
export const DEPTH_PRESETS_CM = [ 0, 50, 150, 300 ]; // spec F02

type Listener = ( scenario: Scenario, previous: Scenario ) => void;

export function createScenarioStore( initial: Partial<Scenario> = {} ) {

	let scenario = normalize( { snowDepthCm: 0, snowfall: 'off', clearance: false, ...initial } );
	const listeners = new Set<Listener>();

	function normalize( s: Scenario ): Scenario {

		const cm = Number.isFinite( s.snowDepthCm ) ? s.snowDepthCm : 0;
		return {
			snowDepthCm: Math.round( Math.min( Math.max( cm, 0 ), MAX_DEPTH_CM ) ),
			snowfall: SNOWFALL_INTENSITIES.includes( s.snowfall ) ? s.snowfall : 'off',
			clearance: s.clearance === true,
		};

	}

	const same = ( a: Scenario, b: Scenario ) => a.snowDepthCm === b.snowDepthCm && a.snowfall === b.snowfall && a.clearance === b.clearance;

	return {
		get: (): Scenario => scenario,
		set( change: Partial<Scenario> ) {

			const next = normalize( { ...scenario, ...change } );
			if ( same( next, scenario ) ) return;
			const previous = scenario;
			scenario = next;
			for ( const listener of listeners ) listener( scenario, previous );

		},
		// Called now with the current scenario, and on every change after.
		subscribe( listener: Listener ) {

			listeners.add( listener );
			listener( scenario, scenario );
			return () => listeners.delete( listener );

		},
	};

}

export type ScenarioStore = ReturnType<typeof createScenarioStore>;
