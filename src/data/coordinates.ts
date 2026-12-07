import * as THREE from 'three';
import { OBB, WGS84_ELLIPSOID } from '3d-tiles-renderer/three';
import type { Site } from './site';

const DEG = Math.PI / 180;

// The scene's frame for a site, taken from naisui-3d (main.ts): everything georeferenced lives
// under `world`, which maps ECEF onto a local frame centered on the site, x = east, y = up,
// z = south (meters), y = 0 on the ground at the center.
export function createCoordinates( site: Site ) {

	const world = new THREE.Group();
	world.matrixAutoUpdate = false;
	const groundEllipsoidHeight = site.groundElevation + site.geoidHeight;
	const enu = new THREE.Matrix4();
	WGS84_ELLIPSOID.getEastNorthUpFrame( site.center.lat * DEG, site.center.lon * DEG, groundEllipsoidHeight, enu );
	world.matrix.makeRotationX( - Math.PI / 2 ).multiply( enu.invert() );
	world.matrixWorldNeedsUpdate = true;
	const fromWorld = world.matrix.clone().invert();

	// Scene position of a point given by latitude, longitude and height above the geoid.
	function toLocal( lat: number, lon: number, elevation: number ) {

		return WGS84_ELLIPSOID.getCartographicToPosition( lat * DEG, lon * DEG, elevation + site.geoidHeight, new THREE.Vector3() ).applyMatrix4( world.matrix );

	}

	const cartographic = { lat: 0, lon: 0, height: 0 };
	function toLatLon( p: THREE.Vector3 ) {

		WGS84_ELLIPSOID.getPositionToCartographic( p.clone().applyMatrix4( fromWorld ), cartographic );
		return { lat: cartographic.lat / DEG, lon: cartographic.lon / DEG, elevation: cartographic.height - site.geoidHeight };

	}

	// Where the camera and the VR rig may go: over the area, up to MAX_ALTITUDE.
	const MAX_ALTITUDE = 2000; // m
	const [ west, south, east, north ] = site.area;
	const bounds = new THREE.Box3().setFromPoints( [ toLocal( south, west, 0 ), toLocal( north, east, 0 ) ] );
	bounds.min.y = - 200;
	bounds.max.y = MAX_ALTITUDE;

	// The same box in ECEF, the tiles' own frame, for loading only what is inside it.
	function loadArea() {

		const box = bounds.clone();
		box.min.y = - 500;
		return new OBB( box, fromWorld.clone() );

	}

	// The bounds' four sides as clipping planes (each keeps what is on its normal's side): the
	// coarse tiles reaching past the area aren't drawn there, and the town stands cut out like a
	// model.
	const clipPlanes = [
		new THREE.Plane( new THREE.Vector3( 1, 0, 0 ), - bounds.min.x ),
		new THREE.Plane( new THREE.Vector3( - 1, 0, 0 ), bounds.max.x ),
		new THREE.Plane( new THREE.Vector3( 0, 0, 1 ), - bounds.min.z ),
		new THREE.Plane( new THREE.Vector3( 0, 0, - 1 ), bounds.max.z ),
	];

	// Size of the area in meters (its longer side).
	const extent = Math.max( bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z );

	return { world, toLocal, toLatLon, bounds, loadArea, clipPlanes, extent };

}

export type Coordinates = ReturnType<typeof createCoordinates>;
