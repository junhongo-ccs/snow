import type { Meta, StoryObj } from '@storybook/html';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CityData } from '../data/city-data-adapter';
import type { RoofSnow } from '../domain/snow/roof-snow';
import { createSanta } from '../figures/santa';
import { createSantaGreeting } from '../figures/santa-greeting';
import './story.css';

// What Santa does when he is pressed: the page's own code (santa.ts, santa-greeting.ts,
// santa-show.ts), on a roof made up here in place of the town.

type Args = { distance: number, depth: number, speed: number, reducedMotion: boolean };

const ROOF = 25; // m
const EDGE_Z = - 60; // the roof's edge, 60 m from the crossing (the origin), facing it
const PITCH = 7 * Math.PI / 180; // looking down at him, about as 降参 does (main.ts)
const LOOK_AT = 0.75; // m over his seat, as there

// A wall of windows, for the stars to be seen against.
function wallTexture() {

	const canvas = document.createElement( 'canvas' );
	canvas.width = canvas.height = 128;
	const ctx = canvas.getContext( '2d' )!;
	ctx.fillStyle = '#8d8f92';
	ctx.fillRect( 0, 0, 128, 128 );
	ctx.fillStyle = '#4d5a68';
	ctx.fillRect( 14, 30, 100, 62 );
	ctx.fillStyle = '#8d8f92';
	ctx.fillRect( 61, 30, 6, 62 );
	const texture = new THREE.CanvasTexture( canvas );
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
	texture.anisotropy = 8;
	return texture;

}

// The view of him. Pressing him, or play(), starts the show.
function createStage( args: Args ) {

	const element = document.createElement( 'div' );
	element.className = 'santa-stage';
	// Set up as the page's (main.ts).
	const renderer = new THREE.WebGLRenderer( { antialias: true, logarithmicDepthBuffer: true } );
	renderer.setPixelRatio( Math.min( devicePixelRatio, 2 ) );
	element.append( renderer.domElement );
	const scene = new THREE.Scene();
	scene.background = new THREE.Color( '#cfe3f2' );
	scene.add( new THREE.HemisphereLight( '#ffffff', '#8a8f7a', 2.2 ) );
	const sun = new THREE.DirectionalLight( '#ffffff', 1.6 );
	sun.position.set( 0.6, 1, 0.3 );
	scene.add( sun );
	const camera = new THREE.PerspectiveCamera( 55, 1, 0.1, 2000 );

	// ── the roof he sits on, some others around, and the snow on them
	const thickness = args.depth / 100;
	const walls = wallTexture();
	const white = new THREE.MeshStandardMaterial( { color: '#f4f8fc', roughness: 1 } );
	function building( x: number, front: number, width: number, long: number, height: number ) {

		const map = walls.clone();
		map.repeat.set( Math.round( width / 3 ), Math.round( height / 3.2 ) );
		const body = new THREE.Mesh( new THREE.BoxGeometry( width, height, long ), new THREE.MeshStandardMaterial( { map, roughness: 1 } ) );
		body.position.set( x, height / 2, front - long / 2 );
		scene.add( body );
		if ( thickness > 0 ) {

			const slab = new THREE.Mesh( new THREE.BoxGeometry( width, thickness, long ), white );
			slab.position.set( x, height + thickness / 2, front - long / 2 );
			scene.add( slab );

		}

		return body;

	}

	const roof = building( 0, EDGE_Z, 24, 18, ROOF );
	building( - 24, EDGE_Z - 4, 18, 22, 17 );
	building( 25, EDGE_Z - 6, 20, 20, 31 );
	building( 4, EDGE_Z - 30, 36, 20, 20 );
	const ground = new THREE.Mesh( new THREE.PlaneGeometry( 400, 400 ).rotateX( - Math.PI / 2 ), thickness > 0 ? white : new THREE.MeshStandardMaterial( { color: '#77797c' } ) );
	scene.add( ground );

	// ── Santa, on the middle of that edge: only what santa.ts asks of the town
	const edge = new Float32Array( [ - 0.9, ROOF / 2, 9, 0.9, ROOF / 2, 9 ] ); // in the roof's own frame
	scene.updateMatrixWorld( true );
	const santa = createSanta( {
		scene,
		city: { buildings: { group: { children: [ roof ] } }, loadedGroundHeightAt: () => 0, roofsInViewNow: () => () => null } as unknown as CityData,
		roofSnow: { outerEdges: () => edge, thickness: () => thickness } as unknown as RoofSnow,
	} );
	santa.sitDown();
	santa.update();
	const { seat, facing } = santa.where()!;
	const chest = seat.clone().setY( seat.y + LOOK_AT );
	const greeting = createSantaGreeting( {
		scene,
		where: () => santa.where(),
		setPose: pose => santa.setPose( pose ),
		reducedMotion: () => args.reducedMotion, // the control's, not this device's
	} );

	const eyeAt = ( d: number ) => chest.clone().addScaledVector( facing, d * Math.cos( PITCH ) ).setY( chest.y + d * Math.sin( PITCH ) );
	camera.position.copy( eyeAt( args.distance ) );
	const controls = new OrbitControls( camera, renderer.domElement );
	controls.target.copy( chest );
	controls.enablePan = false;
	controls.minDistance = 1;
	controls.maxDistance = 29; // within reach of pressing him (30 m)
	controls.update();

	const pointer = greeting.watchPointer( { canvas: renderer.domElement, camera, enabled: () => true } );

	const size = new THREE.Vector2();
	function frame( dt: number ) {

		const w = element.clientWidth, h = element.clientHeight;
		if ( w === 0 || h === 0 ) return;
		if ( renderer.getSize( size ).x !== w || size.y !== h ) {

			renderer.setSize( w, h );
			camera.aspect = w / h;
			camera.updateProjectionMatrix();

		}

		santa.update();
		greeting.update( dt, camera.position, renderer.domElement.height );
		pointer.update();
		renderer.render( scene, camera );

	}

	function dispose() {

		controls.dispose();
		greeting.dispose();
		renderer.dispose();
		renderer.forceContextLoss();

	}

	return { element, play: () => greeting.greet(), frame, dispose };

}

function render( args: Args ) {

	const root = document.createElement( 'div' );
	root.className = 'story-santa';
	const button = document.createElement( 'button' );
	button.type = 'button';
	button.textContent = '動かす';
	const stage = createStage( args );
	button.addEventListener( 'click', () => stage.play() );
	root.append( button, stage.element );

	// Until the story is left (or drawn again for a changed control): the view's GPU memory goes back.
	let last = performance.now(), shown = false;
	function loop( now: number ) {

		if ( root.isConnected ) shown = true;
		else if ( shown ) return stage.dispose();
		const dt = Math.min( 0.1, Math.max( 0, now - last ) / 1000 ) * args.speed;
		last = now;
		stage.frame( dt );
		requestAnimationFrame( loop );

	}

	requestAnimationFrame( loop );
	return root;

}

const meta: Meta<Args> = {
	title: 'サンタを押したとき',
	id: 'santa',
	args: { distance: 2, depth: 150, speed: 1, reducedMotion: false },
	argTypes: {
		distance: { name: 'サンタまで (m)（降参は 2）', control: { type: 'range', min: 1, max: 28, step: 1 } },
		depth: { name: '積雪の高さ (cm)', control: { type: 'range', min: 0, max: 300, step: 10 } },
		speed: { name: '速さ（0.25 でゆっくり）', control: { type: 'range', min: 0.25, max: 1, step: 0.25 } },
		reducedMotion: { name: '動きを減らす設定の端末', control: 'boolean' },
	},
	render,
};
export default meta;

export const Pressed: StoryObj<Args> = { name: '跳ねて、星が弾ける' };
