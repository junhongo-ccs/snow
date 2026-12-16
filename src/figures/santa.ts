import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CityData } from '../data/city-data-adapter';
import type { RoofSnow } from '../domain/snow/roof-snow';
import type { SantaPose } from './santa-show';
import modelUrl from './models/santa.glb?url';

// Santa sitting on the edge of a roof, a different one each time the page opens, his legs over the
// edge, facing the crossing. He sits on the roof's snow, not in it: as high as the roof plus the
// slab of snow on it (roof-snow.ts), rising and sinking with it.
//
// The roof is picked once the first load is in, from the outer roof edges roof-snow.ts found on
// the building tiles then shown: one within FAR of the crossing, high enough that the legs hang free, low or
// as high as the towers. Not always seen from the street: finding him, from above too, is part of
// the fun (the user, 2026-12-08).
//
// 再挑戦 moves him to another roof (the user, 2026-12-15). Only the tiles in view are there to look
// for roofs on, and by then the view may be anywhere, two meters from him even; so the roofs are
// looked for once, as he first sits, and kept.
//
// He comes only with the snow (the user, 2026-12-16): with next to none on the ground he is away
// (main.ts says when), and back on the same roof once it lies again.
//
// The model: "Seated Santa Claus" by restore50, CC BY 4.0 (README, 3D モデル), lightened from
// 330k triangles to about 16k.

// The model's own measures (its units, y up, facing +z): the bottom of the seat, and the front of
// it, where the legs bend down (measured on the lightened model, 2026-12-08).
const SEAT_BOTTOM = - 0.40;
const SEAT_FRONT = 0.02;
const MODEL_HEIGHT = 1.9;
// A man sitting, hat and all, about 1.5 m: the seat 0.43 m over his heels.
const HEIGHT = 1.5; // m
// How much he glows while the VR ray points at him (santa-greeting.ts): VR has no cursor.
const LIT = 0.25;
// The top of his head is read from the model (headTop below): the band of it, from its highest
// point down, whose middle is taken as where the head is, across.
const HEAD_BAND = 0.3; // m

// Which edges will do.
// FAR: 150 until 2026-12-15 (the user: with the radar and 降参, farther is fine). The town ends 400 m
// off on each side (site.ts), and the tiles reach past that, undrawn, where no one can go: he keeps
// well inside.
const NEAR = 20, FAR = 350; // m from the crossing's middle, across
const LOW = 6; // m at least over the ground below the edge
const FACING_WITHIN = 45; // degrees between where he looks and the crossing's middle
const MIN_LENGTH = 1.6; // m of edge to sit on (he is about 1.2 m wide)
const LEVEL = 0.15; // m: the edge's ends at most this far apart in height
const FREE_BELOW = 2.5; // m: nothing (a lower roof, an eave) this near under his feet
// Nor anything up to his feet this near in front of him, where 降参 puts the eye, 2 m off (main.ts):
// it was inside a building for 1 roof in 10, and elsewhere a low wall hid him to the chest
// (2026-12-15). Looked for close together, as such walls are thin.
const FREE_IN_FRONT = Array.from( { length: 15 }, ( _, i ) => 0.3 + 0.15 * i ); // m out from the edge, to 2.4
const FREE_ASIDE = [ - 0.4, 0, 0.4 ]; // m along it
const FEET = 0.4; // m under his seat
const SKY = 1000; // m, over every roof
// The roofs kept for 再挑戦, and how long a frame may go on looking for them.
const SPOTS = 40;
const LOOK_FOR = 3; // ms
const APART = 40; // m at least between any two of them: nearer, it looked like the same place again
// (the user, 2026-12-15)

export function createSanta( { scene, city, roofSnow }: {
	scene: THREE.Scene,
	city: CityData,
	roofSnow: RoofSnow, // the buildings' (main.ts): their edges, and the snow on them
} ) {

	const santa = new THREE.Group();
	santa.name = 'santa';
	santa.visible = false;
	scene.add( santa );

	new GLTFLoader().loadAsync( modelUrl ).then( gltf => {

		const model = gltf.scene;
		// Seat front on the group's origin: the group goes on the edge's top.
		const scale = HEIGHT / MODEL_HEIGHT;
		model.scale.setScalar( scale );
		model.position.set( 0, - SEAT_BOTTOM * scale, - SEAT_FRONT * scale );
		santa.add( model );
		measureHeadTop( model );

	} ).catch( error => console.error( 'サンタを読み込めませんでした', error ) );

	// The edge he sits on: the point on it (scene), and the roof's height there without snow.
	let seat: THREE.Vector3 | null = null;
	let here = true; // or away, his roof kept

	// The top of his head in the group's own frame, for the greeting's bubble (santa-greeting.ts).
	// Not over the edge's point: he sits on the edge, his body and head back over the roof, and the
	// 1.5 m counts the legs hanging below the seat. A bubble put at his middle + 0.75 m stood half
	// a meter over his head and off to one side (the user, 2026-12-11). Until the model is in, a guess.
	const headTop = new THREE.Vector3( 0, HEIGHT * 0.7, 0 );

	// Read once from the model's vertices: the highest point, and the middle across of the top band.
	function measureHeadTop( model: THREE.Object3D ) {

		santa.updateMatrixWorld( true );
		const toGroup = new THREE.Matrix4().copy( santa.matrixWorld ).invert();
		const toLocal = new THREE.Matrix4(), v = new THREE.Vector3();
		const meshes: { position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, matrix: THREE.Matrix4 }[] = [];
		model.traverse( obj => {

			const mesh = obj as THREE.Mesh;
			if ( mesh.isMesh ) meshes.push( { position: mesh.geometry.getAttribute( 'position' ), matrix: toLocal.multiplyMatrices( toGroup, mesh.matrixWorld ).clone() } );

		} );
		let top = - Infinity;
		for ( const { position, matrix } of meshes ) {

			for ( let i = 0; i < position.count; i ++ ) top = Math.max( top, v.fromBufferAttribute( position, i ).applyMatrix4( matrix ).y );

		}

		let x = 0, z = 0, n = 0;
		for ( const { position, matrix } of meshes ) {

			for ( let i = 0; i < position.count; i ++ ) {

				v.fromBufferAttribute( position, i ).applyMatrix4( matrix );
				if ( v.y < top - HEAD_BAND ) continue;
				x += v.x;
				z += v.z;
				n ++;

			}

		}

		if ( n > 0 ) headTop.set( x / n, top, z / n );

	}

	const from = new THREE.Vector3(), to = new THREE.Vector3(), along = new THREE.Vector3();
	const outward = new THREE.Vector3(), middle = new THREE.Vector3();
	const UP = new THREE.Vector3( 0, 1, 0 );
	const cosFacing = Math.cos( FACING_WITHIN * Math.PI / 180 );

	type Candidate = { point: THREE.Vector3, outward: THREE.Vector3 };

	// The edges of the building tiles shown now that would do, before the costlier tests.
	function candidates(): Candidate[] {

		const found: Candidate[] = [];
		const tiles = city.buildings.group.children; // the tiles shown (their parents are out)
		for ( const tile of tiles ) tile.traverse( obj => {

			const mesh = obj as THREE.Mesh;
			if ( ! mesh.isMesh ) return;
			const edges = roofSnow.outerEdges( mesh );
			for ( let i = 0; i < edges.length; i += 6 ) {

				from.fromArray( edges, i ).applyMatrix4( mesh.matrixWorld );
				to.fromArray( edges, i + 3 ).applyMatrix4( mesh.matrixWorld );
				if ( Math.abs( from.y - to.y ) > LEVEL ) continue;
				along.subVectors( to, from ).setY( 0 );
				const length = along.length();
				if ( length < MIN_LENGTH ) continue;
				// Somewhere along it, clear of its ends.
				const t = 0.5 + ( Math.random() - 0.5 ) * ( 1 - MIN_LENGTH / length );
				middle.lerpVectors( from, to, t );
				const across = Math.hypot( middle.x, middle.z );
				if ( across < NEAR || across > FAR ) continue;
				// Outside is to the right of from → to seen from above (roof-snow.ts).
				outward.crossVectors( along, UP ).normalize();
				if ( - ( outward.x * middle.x + outward.z * middle.z ) / across < cosFacing ) continue;
				found.push( { point: middle.clone(), outward: outward.clone() } );

			}

		} );
		return found;

	}

	// High enough over the ground, nothing just under the feet, and nothing standing right in front.
	function fits( { point, outward }: Candidate, roofBelow: CityData[ 'roofBelow' ] ) {

		const outX = point.x + outward.x * 0.7, outZ = point.z + outward.z * 0.7;
		const ground = city.loadedGroundHeightAt( outX, outZ );
		if ( ground === null || point.y - ground < LOW ) return false;
		const below = roofBelow( outX, point.y - 0.05, outZ );
		if ( below !== null && below > point.y - FREE_BELOW ) return false;
		return FREE_IN_FRONT.every( out => FREE_ASIDE.every( side => {

			const roof = roofBelow( point.x + outward.x * out - outward.z * side, SKY, point.z + outward.z * out + outward.x * side );
			return roof === null || roof <= point.y - FEET;

		} ) );

	}

	// Where he may sit, all APART from each other: those he hasn't sat on yet, and those he has, the
	// longest ago first, where he is now last. And what is left to look through for more.
	const waiting: Candidate[] = [];
	const used: Candidate[] = [];
	let untried: Candidate[] = [];
	let roofBelow: CityData[ 'roofBelow' ] = () => null;

	// Looks through them until `enough` are waiting, or for `ms`.
	function look( enough: number, ms = Infinity ) {

		const until = performance.now() + ms;
		const near = ( a: Candidate, b: Candidate ) => Math.hypot( a.point.x - b.point.x, a.point.z - b.point.z ) < APART;
		while ( waiting.length < enough && untried.length > 0 && performance.now() < until ) {

			const candidate = untried.pop()!;
			if ( waiting.some( s => near( s, candidate ) ) || used.some( s => near( s, candidate ) ) ) continue;
			if ( fits( candidate, roofBelow ) ) waiting.push( candidate );

		}

	}

	function sitOn( spot: Candidate ) {

		used.push( spot );
		seat = spot.point;
		santa.position.copy( seat );
		// The model looks along +z; a turn about y by atan2(x, z) faces it along (x, z).
		santa.rotation.y = Math.atan2( spot.outward.x, spot.outward.z );
		santa.visible = here;
		update();

	}

	// Picks the roof, once the first load is in (main.ts). False if none would do.
	function sitDown() {

		waiting.length = used.length = 0;
		untried = candidates();
		// In a random order.
		for ( let i = untried.length - 1; i > 0; i -- ) {

			const j = Math.floor( Math.random() * ( i + 1 ) );
			[ untried[ i ], untried[ j ] ] = [ untried[ j ], untried[ i ] ];

		}

		roofBelow = city.roofsInViewNow();
		look( 1 );
		const first = waiting.shift();
		if ( ! first ) return false;
		sitOn( first );
		return true;

	}

	// 再挑戦: to another roof, well away from this one and from all he has sat on, until there are no
	// more; then round again from the first. False if there is no other.
	function sitElsewhere() {

		if ( ! seat ) return false;
		look( 1 ); // pressed before another has been found
		const next = waiting.shift() ?? ( used.length > 1 ? used.shift() : undefined );
		if ( ! next ) return false;
		sitOn( next );
		return true;

	}

	let lift = 0; // m over his seat, hopping (santa-show.ts)

	// On the snow on the roof.
	function update() {

		if ( seat ) santa.position.y = seat.y + roofSnow.thickness() + lift;

	}

	// Call once a frame.
	function frame() {

		update();
		if ( seat && untried.length > 0 ) {

			look( SPOTS - used.length, LOOK_FOR );
			if ( waiting.length + used.length >= SPOTS ) untried = [];
			if ( untried.length === 0 ) roofBelow = () => null; // lets go of the tiles

		}

	}

	// Hopping, squashed or stretched about his seat (the group's origin).
	function setPose( pose: SantaPose ) {

		lift = pose.lift;
		santa.scale.set( pose.wide, pose.tall, pose.wide );
		update();

	}

	// Where he is: his seat on the snow now and his middle, neither moving as he hops; the top of
	// his head, which does; and the way he faces, level. Null until he sits. From his position and
	// turn, not his matrix, which is a frame behind. Null while he is away, too.
	function where() {

		if ( ! seat || ! here ) return null;
		const on = santa.position.clone().setY( santa.position.y - lift );
		const middle = on.clone().setY( on.y + HEIGHT / 2 );
		const top = headTop.clone().multiply( santa.scale ).applyAxisAngle( UP, santa.rotation.y ).add( santa.position );
		const facing = new THREE.Vector3( Math.sin( santa.rotation.y ), 0, Math.cos( santa.rotation.y ) );
		return { seat: on, middle, top, facing };

	}

	function setHere( on: boolean ) {

		here = on;
		santa.visible = here && seat !== null;

	}

	// Lit a little, or not: while the VR ray points at him from near enough to press him.
	function setLit( on: boolean ) {

		santa.traverse( obj => {

			const material = ( obj as THREE.Mesh ).material as THREE.MeshStandardMaterial | undefined;
			if ( material?.emissive ) material.emissive.setScalar( on ? LIT : 0 );

		} );

	}

	return { sitDown, sitElsewhere, update: frame, where, setHere, setPose, setLit, get here() { return here; }, get seated() { return seat !== null; } };

}
