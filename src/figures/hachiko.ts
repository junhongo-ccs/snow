import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Coordinates } from '../data/coordinates';
import type { CityData } from '../data/city-data-adapter';
import modelUrl from './models/hachiko.glb?url';

// 忠犬ハチ公像 where it stands, facing the station where Hachikō waited for his master. Snow
// buries it from its pedestal up, so the depth reads against something real at the crossing (the
// street furniture and the signals were taken out, 2026-12-07): at 100 cm half the pedestal, at
// 200 cm up to his head. Nothing to do for that: the snow surface is drawn over it.
//
// The model: "渋谷駅ハチ公像 Hachiko Statue Loyal Akita Inu (3D)" by Elliott Santana, CC BY 4.0
// (README, 3D モデル), lightened to about 5,100 triangles.

// OpenStreetMap's 忠犬ハチ公像 (node 597685675).
const AT = { lat: 35.6590597, lon: 139.7006279 };
// Toward ハチ公口, about 40 m away at 63–70° (OpenStreetMap), and SHIBU HACHI BOX, said to be
// where he looks, 15 m away at 82°. Degrees clockwise from north.
const FACING = 70;
// A copy the size of the statue stands about 2 m with its pedestal (神奈川新聞, 大和市のデコハチ公).
const HEIGHT = 2; // m

export function createHachiko( { scene, coords, city, groundElevation }: {
	scene: THREE.Scene,
	coords: Coordinates,
	city: CityData,
	groundElevation: number, // m above the geoid, until the ground under it is loaded
} ) {

	const statue = new THREE.Group();
	statue.name = 'hachiko';
	statue.position.copy( coords.toLocal( AT.lat, AT.lon, groundElevation ) );
	// The model looks along -z; the scene's north is -z, and a turn about y by -FACING faces it there.
	statue.rotation.y = - FACING * Math.PI / 180;
	scene.add( statue );

	new GLTFLoader().loadAsync( modelUrl ).then( gltf => {

		const model = gltf.scene;
		model.traverse( obj => {

			const material = ( obj as THREE.Mesh ).material as THREE.MeshStandardMaterial | undefined;
			if ( ! material?.isMeshStandardMaterial ) return;
			// The bronze comes as a metal, which with no environment map reflects nothing and draws
			// near black (as PLATEAU's walls did); the marble polished; the name on the pedestal glowing
			// (emissive strength 10). All matte, the name too.
			material.metalness = 0;
			material.roughness = Math.max( material.roughness, 0.7 );
			material.emissive.setRGB( 0, 0, 0 );

		} );

		// To HEIGHT, its base's middle on the statue's point.
		const box = new THREE.Box3().setFromObject( model );
		const size = box.getSize( new THREE.Vector3() );
		model.scale.setScalar( HEIGHT / size.y );
		box.setFromObject( model );
		const center = box.getCenter( new THREE.Vector3() );
		model.position.set( - center.x, - box.min.y, - center.z );
		statue.add( model );

	} ).catch( error => console.error( 'ハチ公像を読み込めませんでした', error ) );

	// Onto the ground as it loads (the coarse tiles' can be meters off), now and then.
	let sinceGround = Infinity;
	function update( dt: number ) {

		sinceGround += dt;
		if ( sinceGround < 0.5 ) return;
		sinceGround = 0;
		const ground = city.loadedGroundHeightAt( statue.position.x, statue.position.z );
		if ( ground !== null ) statue.position.y = ground;

	}

	return { update };

}
