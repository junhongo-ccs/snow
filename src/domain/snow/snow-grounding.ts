import type { CityData } from '../../data/city-data-adapter';
import type { SnowSurface } from './snow-surface';

// M10 SnowGrounding: where the user's feet go, on the snow. The floor is the higher of
//   - the ground plus the snow's depth now (the snow lies on the ground, spec F02), and
//   - a roof (no snow on roofs in the MVP).
// A roof lower than the snow's surface is buried, and the user stands on the snow above it.
//
// The ground and roof under the user are measured a few times a second (`measure`: the ground from
// the elevation data, the roof by a raycast of the buildings), and the snow's depth, which changes
// smoothly, is added every frame (`floor`): the feet follow the snow as it rises and falls.

export type Footing = {
	ground: number | null, // terrain height under the point, scene meters
	roof: number | null, // the highest roof below head height, or null
};

// From naisui-3d (vr.ts, floorUnder): look for the floor from a little above the feet, so walking
// under something (a bridge, an overhang) doesn't lift the user onto it.
const HEAD_ROOM = 2; // m above the feet

export function createSnowGrounding( { city, snow }: { city: CityData, snow: SnowSurface } ) {

	// The ground and roof under the feet at (x, y, z). The ground is the ground beneath the snow;
	// `floor` adds the depth.
	function measure( x: number, y: number, z: number ): Footing {

		return { ground: city.groundHeightAt( x, z ), roof: city.roofBelow( x, y + HEAD_ROOM, z ) };

	}

	// The floor from a measured footing, with the snow as deep as it is now.
	function floor( footing: Footing ): number {

		const onSnow = footing.ground === null ? - Infinity : footing.ground + snow.currentDepthMeters();
		return Math.max( onSnow, footing.roof ?? - Infinity );

	}

	return { measure, floor };

}

export type SnowGrounding = ReturnType<typeof createSnowGrounding>;
