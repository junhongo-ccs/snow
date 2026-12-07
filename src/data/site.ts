// The place this build shows: 渋谷スクランブル交差点 and its surroundings.
// Heights: `groundElevation` is above the geoid (as GSI gives it); PLATEAU's tiles are above the
// ellipsoid, so the geoid height is added wherever the two meet (see coordinates.ts, terrain.ts).

export type Site = {
	name: string,
	// The scene's origin: x = east, y = up, z = south (meters), y = 0 on the ground here.
	center: { lat: number, lon: number },
	groundElevation: number, // m above the geoid at the center
	geoidHeight: number, // m, ellipsoid minus geoid at the center
	// The part shown and loaded: [west, south, east, north] in degrees.
	area: [ number, number, number, number ],
	// PLATEAU building tilesets (LOD2). ?bldg=plain picks the untextured one, to compare their
	// weight on the Quest (Gate G1).
	buildings: { textured: string, plain: string },
	// PLATEAU bridge tileset (LOD2): elevated roads and walkways, the expressway over Route 246.
	bridges: string,
	// PLATEAU city furniture tileset (LOD3): signals, signs, lamps, guardrails. As the snow buries
	// them, the depth reads at a glance.
	furniture: string,
	// Where VR starts: a point on the street and a point to face ([lat, lon]), with the street's
	// elevation above the geoid. From the street, not a building's point, so the user isn't
	// placed inside walls.
	vrStart: { at: [ number, number ], elevation: number, facing: [ number, number ] },
};

// PLATEAU data catalog (https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets), 渋谷区
// 13113, 2025. The URLs change when the catalog gets a new year's data: look them up there again.
const PLATEAU = 'https://assets.cms.plateau.reearth.io/assets';

export const SHIBUYA: Site = {
	name: '渋谷スクランブル交差点',
	center: { lat: 35.6595, lon: 139.7005 },
	// GSI elevation API at the center: 15.2 m, from the 1 m laser survey (2026-12-07).
	groundElevation: 15.2,
	// GSI geoid API (geoidcalc) at the center: 36.8772 m (2026-12-07).
	geoidHeight: 36.8772,
	// About 800 m square around the crossing (±400 m). Narrow it if the Quest can't hold the
	// buildings (Gate G1).
	area: [ 139.6961, 35.6559, 139.7049, 35.6631 ],
	buildings: {
		textured: `${ PLATEAU }/16/b016d3-42ef-4428-ad99-d229310b39fd/13113_shibuya-ku_pref_2025_citygml_1_op_bldg_3dtiles_13113_shibuya-ku_lod2/tileset.json`,
		plain: `${ PLATEAU }/4c/92c509-8082-47cb-9c0c-cab712d49dbd/13113_shibuya-ku_pref_2025_citygml_1_op_bldg_3dtiles_13113_shibuya-ku_lod2_no_texture/tileset.json`,
	},
	// 3D Tiles 1.1 (glb, textured, no Draco). 35 tiles over the area, up to about 35 m above the
	// ground south-west of the crossing (the Shuto Expressway No. 3 over Route 246).
	bridges: `${ PLATEAU }/37/acee1e-84d2-457d-a6a6-486d52cdb1a1/13113_shibuya-ku_pref_2025_citygml_1_op_brid_3dtiles_lod2/tileset.json`,
	// 3D Tiles 1.0 (b3dm, Draco, textured). 91 small tiles over the area (a few hundred triangles
	// each), each with a texture of its own.
	furniture: `${ PLATEAU }/ec/00bf52-fdbf-4c0c-8ed8-3a9e1f5ea146/13113_shibuya-ku_pref_2025_citygml_1_op_frn_3dtiles_lod3/tileset.json`,
	// The middle of the crossing, looking north-west toward Center-gai.
	vrStart: { at: [ 35.6595, 139.7005 ], elevation: 15.2, facing: [ 35.6601, 139.6999 ] },
};
