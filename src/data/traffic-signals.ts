import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import data from './osm-traffic-signals.json';
import type { Coordinates } from './coordinates';

// Traffic signals at the crossing and around it: where OpenStreetMap has them
// (highway=traffic_signals, 58 in the area, fetched once into osm-traffic-signals.json), as a
// generic Japanese signal: a pole, an arm, a horizontal three-lamp head, a pedestrian signal.
// The shape is a stand-in, not the real one; the places are OpenStreetMap's.
//
// Why: PLATEAU 渋谷区's street furniture lies only along Meiji-dori east of the station, nothing at
// the crossing. Something standing in the street shows how deep the snow is, and signals are what
// OpenStreetMap maps there (no lamps or signs to speak of).
//
// The arm points toward the crossing: for the signals at it, that is over the road. All 58 are one
// mesh, one draw call. They stand on the ground as soon as its elevation is loaded under them.

const POLE_HEIGHT = 5.5; // m
const ARM_LENGTH = 3; // m
const ARM_HEIGHT = 5.2; // m
const COLORS = {
	pole: new THREE.Color( '#9aa1a8' ),
	head: new THREE.Color( '#2b2f36' ),
	green: new THREE.Color( '#2fbf71' ),
	yellow: new THREE.Color( '#f2c94c' ),
	red: new THREE.Color( '#eb5757' ),
};

// One part: a geometry, colored, placed by a matrix.
function part( geometry: THREE.BufferGeometry, color: THREE.Color, matrix: THREE.Matrix4 ) {

	geometry.applyMatrix4( matrix );
	const colors = new Float32Array( geometry.getAttribute( 'position' ).count * 3 );
	for ( let i = 0; i < colors.length; i += 3 ) color.toArray( colors, i );
	geometry.setAttribute( 'color', new THREE.BufferAttribute( colors, 3 ) );
	return geometry;

}

// A signal at the origin with its arm along +x.
function signalParts(): THREE.BufferGeometry[] {

	const m = ( x: number, y: number, z: number ) => new THREE.Matrix4().makeTranslation( x, y, z );
	const parts = [
		part( new THREE.CylinderGeometry( 0.1, 0.12, POLE_HEIGHT, 8 ), COLORS.pole, m( 0, POLE_HEIGHT / 2, 0 ) ),
		part( new THREE.BoxGeometry( ARM_LENGTH, 0.12, 0.12 ), COLORS.pole, m( ARM_LENGTH / 2, ARM_HEIGHT, 0 ) ),
		part( new THREE.BoxGeometry( 1.25, 0.45, 0.25 ), COLORS.head, m( ARM_LENGTH - 0.4, ARM_HEIGHT - 0.35, 0 ) ),
		// The pedestrian signal, on the pole.
		part( new THREE.BoxGeometry( 0.35, 0.6, 0.25 ), COLORS.head, m( 0, 2.6, 0.2 ) ),
	];
	// Three lamps on each face of the head (it is seen from both ways).
	[ COLORS.green, COLORS.yellow, COLORS.red ].forEach( ( color, i ) => {

		for ( const side of [ - 1, 1 ] ) {

			const lamp = new THREE.CylinderGeometry( 0.15, 0.15, 0.04, 12 ).rotateX( Math.PI / 2 );
			parts.push( part( lamp, color, m( ARM_LENGTH - 0.8 + i * 0.4, ARM_HEIGHT - 0.35, side * 0.14 ) ) );

		}

	} );
	return parts;

}

export function createTrafficSignals( { coords, scene, groundHeightAt }: {
	coords: Coordinates,
	scene: THREE.Scene,
	groundHeightAt: ( x: number, z: number ) => number | null,
} ) {

	const spots = data.signals.map( s => coords.toLocal( s.lat, s.lon, 0 ) );
	const material = new THREE.MeshLambertMaterial( { vertexColors: true } );
	let mesh: THREE.Mesh | null = null;
	let sinceTry = Infinity;

	// Built once the ground is known under every signal (its elevation loaded), so each stands on it.
	function build() {

		const grounds = spots.map( p => groundHeightAt( p.x, p.z ) );
		if ( grounds.some( g => g === null ) ) return false;
		const geometries: THREE.BufferGeometry[] = [];
		spots.forEach( ( p, i ) => {

			const toward = new THREE.Vector3( - p.x, 0, - p.z );
			const angle = toward.lengthSq() > 9 ? Math.atan2( - toward.z, toward.x ) : 0;
			const place = new THREE.Matrix4().makeRotationY( angle ).setPosition( p.x, grounds[ i ]!, p.z );
			for ( const g of signalParts() ) geometries.push( g.applyMatrix4( place ) );

		} );
		mesh = new THREE.Mesh( mergeGeometries( geometries ), material );
		mesh.name = 'traffic-signals';
		scene.add( mesh );
		return true;

	}

	// Once a frame until built, trying once a second.
	function update( dt: number ) {

		if ( mesh ) return;
		sinceTry += dt;
		if ( sinceTry < 1 ) return;
		sinceTry = 0;
		build();

	}

	return { update, count: spots.length };

}
