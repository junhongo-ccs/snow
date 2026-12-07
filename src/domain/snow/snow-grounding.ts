import type { CityData } from '../../data/city-data-adapter';
import type { SnowSurface } from './snow-surface';

// M10 SnowGrounding: where the user's feet go, on the snow. The floor is the higher of the ground
// and a roof, plus the snow's depth now: the snow lies on both, as deep (spec F02; roof-snow.ts).
// A roof lower than the snow's surface is buried, and the user stands on the snow above it. On a
// road the virtual clearance has cleared (M06), the floor is the road itself.
//
// The ground and roof under the user are measured a few times a second (`measure`: the ground from
// the elevation data, the roof by a raycast of the buildings), and the snow's depth, which changes
// smoothly, is added every frame (`floor`): the feet follow the snow as it rises and falls.

export type Footing = {
	ground: number | null, // terrain height under the point, scene meters
	roof: number | null, // the highest roof below head height, or null
	cleared: boolean, // on a road cleared of snow (M06)
};

// From naisui-3d (vr.ts, floorUnder): look for the floor from a little above the feet, so walking
// under something (a bridge, an overhang) doesn't lift the user onto it.
const HEAD_ROOM = 2; // m above the feet

export function createSnowGrounding( { city, snow, clearedAt }: {
	city: CityData,
	snow: SnowSurface,
	clearedAt: ( x: number, z: number ) => boolean, // the snow cleared there now (M06)
} ) {

	// The ground and roof under the feet at (x, y, z). The ground is the ground beneath the snow;
	// `floor` adds the depth.
	function measure( x: number, y: number, z: number ): Footing {

		return { ground: city.groundHeightAt( x, z ), roof: city.roofBelow( x, y + HEAD_ROOM, z ), cleared: clearedAt( x, z ) };

	}

	// The floor from a measured footing, with the snow as deep as it is now.
	function floor( footing: Footing ): number {

		const ground = footing.ground ?? - Infinity;
		const roof = footing.roof ?? - Infinity;
		// A roof or deck keeps its snow; the clearance is the road's.
		if ( roof > ground ) return roof + snow.currentDepthMeters();
		return ground + ( footing.cleared ? 0 : snow.currentDepthMeters() );

	}

	return { measure, floor };

}

export type SnowGrounding = ReturnType<typeof createSnowGrounding>;
