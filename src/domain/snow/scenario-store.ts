// M02 ScenarioStore: the scenario in one place. The PC's slider and the Quest's buttons change it
// here (and only here: spec 3.2, the UI doesn't touch the drawing), and what draws it follows it:
// the snow (M03) takes the depth as its target and moves there smoothly.
//
// Only what is in use so far. The spec's other fields (camera mode, quality) come with their
// modules.

import { MAX_DEPTH } from './snow-surface';

export type SnowfallIntensity = 'off' | 'low' | 'medium' | 'high';
export const SNOWFALL_LABELS: Record<SnowfallIntensity, string> = { off: '切', low: '弱', medium: '中', high: '強' };

export type Scenario = {
	snowDepthCm: number, // the target depth, 0..300, whole centimeters
	snowing: boolean, // snow falling or not; how hard follows the depth (snowfallIntensity, spec F04)
	clearance: boolean, // the wide roadways cleared of snow, virtually (spec F05, M06)
};

// How hard the snow falls: chosen by no one, it goes with the depth, so deeper snow falls harder
// (2026-12-08). Light at the 50 cm preset, moderate at 150, heavy at 300, changing halfway
// between them. From the target depth, so a preset changes it at once.
export function snowfallIntensity( s: Scenario ): SnowfallIntensity {

	if ( ! s.snowing ) return 'off';
	return s.snowDepthCm <= 90 ? 'low' : s.snowDepthCm <= 220 ? 'medium' : 'high';

}

export const MAX_DEPTH_CM = MAX_DEPTH * 100;
export const SANTA_COMES_OVER_CM = 10; // Santa is there only with more snow than this (the user, 2026-12-16)
export const DEPTH_PRESETS_CM = [ 0, 50, 150, 300 ]; // spec F02

type Listener = ( scenario: Scenario, previous: Scenario ) => void;

export function createScenarioStore( initial: Partial<Scenario> = {} ) {

	let scenario = normalize( { snowDepthCm: 0, snowing: false, clearance: false, ...initial } );
	const listeners = new Set<Listener>();

	function normalize( s: Scenario ): Scenario {

		const cm = Number.isFinite( s.snowDepthCm ) ? s.snowDepthCm : 0;
		return {
			snowDepthCm: Math.round( Math.min( Math.max( cm, 0 ), MAX_DEPTH_CM ) ),
			snowing: s.snowing === true,
			clearance: s.clearance === true,
		};

	}

	const same = ( a: Scenario, b: Scenario ) => a.snowDepthCm === b.snowDepthCm && a.snowing === b.snowing && a.clearance === b.clearance;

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
