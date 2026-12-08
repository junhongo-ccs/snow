import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SHIBUYA } from '../data/site';
import { createCoordinates } from '../data/coordinates';
import { createCityData, type View } from '../data/city-data-adapter';
import { BASE_MAPS, type BaseMapKey } from '../data/terrain';
import { initXREntry, type Pose } from '../xr/xr-entry';
import { createSnowSurface, type SnowMethod } from '../domain/snow/snow-surface';
import { createReporter } from '../diagnostics/report';
import { createSnowGrounding } from '../domain/snow/snow-grounding';
import { createXRLocomotion } from '../xr/xr-locomotion';
import { createScenarioStore, DEPTH_PRESETS_CM, MAX_DEPTH_CM } from '../domain/snow/scenario-store';
import { createXRSnowControl } from '../xr/xr-snow-control';
import { addRoofSnow } from '../domain/snow/roof-snow';
import { createStreetView } from '../experience/street-view';
import { createTouchStick } from '../experience/touch-stick';
import { createPerfMeter } from '../diagnostics/perf-meter';
import { createLoadingBar } from './loading-bar';
import { createSnowfall } from '../rendering/snowfall-effect';
import { SNOWFALL_INTENSITIES, SNOWFALL_LABELS, type SnowfallIntensity } from '../domain/snow/scenario-store';
import { createClearanceWalls, loadClearanceMask, type ClearanceMask, type ClearanceWalls } from '../domain/snow/clearance-mask';
import './style.css';

// 渋谷 on a PC and in a Quest's browser, with an even layer of snow (M03) whose depth is set on
// the panel's slider or with A / B in VR (M02). The page wires the parts together: what to load
// is M01's (src/data), the snow and the scenario src/domain/snow, VR src/xr.
//   ?snow=<cm>            the snow's depth, 0–300 (default 0); kept up to date as it changes
//   ?fall=low|medium|high falling snow (default none); kept up to date too
//   ?clear=1              the wide roadways cleared of snow, virtually (M06); kept up to date too
//   ?snowMethod=lift|layer how the snow is drawn (snow-surface.ts; Gate G2 compares the two)
//   ?view=o,x,y,z,tx,ty,tz  the view from above: camera and the point it looks at (scene meters)
//   ?view=s,x,z,yaw,pitch   the view from the street: where, and which way (degrees)
//                         (both kept up to date as the view moves, spec F06)
//   ?base=photo|pale|std  the map over the ground (default: the aerial photo)
//   ?bldg=plain           untextured LOD2 buildings, to compare their weight (Gate G1)
//   ?tex=<px>             the textured buildings' largest texture side (default 1024, a phone 512;
//                         the data's own is 4096, which doesn't fit in memory)
//   ?ui=touch|desktop     the phone's screen (stick, lighter tiles) or the PC's, whatever the device

const params = new URLSearchParams( location.search );
const $ = <T extends HTMLElement>( sel: string ) => document.querySelector( sel ) as T;
const site = SHIBUYA;
const askedBase = params.get( 'base' );
const baseMap: BaseMapKey = askedBase && askedBase in BASE_MAPS ? askedBase as BaseMapKey : 'photo';
const plainBuildings = params.get( 'bldg' ) === 'plain';
// A phone or tablet (or ?ui=touch, to try it on a PC): the stick on the street, and tiles in a
// smaller memory. Quest's browser counts as a touch screen too (its controllers' rays act as
// fingers), but it is no phone: it needs the headset's memory and its controls.
const isQuest = navigator.userAgent.includes( 'Quest' );
const touchUI = params.get( 'ui' ) === 'touch' || ( params.get( 'ui' ) !== 'desktop' && ! isQuest && matchMedia( '(pointer: coarse)' ).matches );
// The textures take most of the tiles' memory: on a phone a quarter of the PC's, to fit its budget
// (city-data-adapter.ts, CACHE.phone).
const DEFAULT_TEXTURE_SIZE = touchUI ? 512 : 1024;
const textureSize = Number( params.get( 'tex' ) ) > 0 ? Number( params.get( 'tex' ) ) : DEFAULT_TEXTURE_SIZE;
if ( touchUI ) document.body.classList.add( 'touch-ui' );

// ─── renderer / scene ───────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer( { antialias: true, logarithmicDepthBuffer: true } );
const DEFAULT_PIXEL_RATIO = Math.min( window.devicePixelRatio, 2 );
renderer.setPixelRatio( DEFAULT_PIXEL_RATIO );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.xr.enabled = true;
document.body.appendChild( renderer.domElement );

const scene = new THREE.Scene();
scene.background = new THREE.Color( '#cfe3f2' );
scene.add( new THREE.HemisphereLight( '#ffffff', '#8a8f7a', 2.2 ) );
const sun = new THREE.DirectionalLight( '#ffffff', 1.6 );
sun.position.set( 0.6, 1, 0.3 );
scene.add( sun );

const coords = createCoordinates( site );
scene.add( coords.world );
renderer.clippingPlanes = coords.clipPlanes;

const camera = new THREE.PerspectiveCamera( 55, window.innerWidth / window.innerHeight, 0.1, 2e6 );
const rig = new THREE.Group();
rig.add( camera );
scene.add( rig );

// ─── the city (M01) ─────────────────────────────────────────────────────────
const city = createCityData( { site, coords, baseMap, plainBuildings, textureSize } );
if ( touchUI ) city.setCacheBudget( 'phone' );

// ─── the snow (M03) ─────────────────────────────────────────────────────────
const snowMethod: SnowMethod = params.get( 'snowMethod' ) === 'lift' ? 'lift' : 'layer';
// Before the first update, so it sees every terrain tile as it loads.
const snow = createSnowSurface( { terrain: city.terrain, method: snowMethod, scene } );

// Falling snow, and its haze (M05), as the scenario says.
const snowfall = createSnowfall( { scene, groundHeightAt: ( x, z ) => city.groundHeightAt( x, z ) } );

// And on the roofs and bridge decks: whitening, and a slab as thick as the snow on the ground.
const roofSnow = addRoofSnow( { tiles: city.buildings, snow, toScene: coords.world.matrix } );
const bridgeSnow = addRoofSnow( { tiles: city.bridges, snow, toScene: coords.world.matrix } );

// ─── the scenario (M02) ─────────────────────────────────────────────────────
// The slider and the Quest's buttons set the depth here; the snow follows it smoothly. The page
// opens with the URL's depth already in place, not rising to it.
const store = createScenarioStore( {
	snowDepthCm: Number( params.get( 'snow' ) ) || 0,
	snowfall: ( params.get( 'fall' ) ?? 'off' ) as SnowfallIntensity,
	clearance: params.get( 'clear' ) === '1',
} );
snow.jumpToDepthMeters( store.get().snowDepthCm / 100 );
store.subscribe( ( s, previous ) => {

	if ( s === previous || s.snowDepthCm !== previous.snowDepthCm ) snow.setTargetDepthMeters( s.snowDepthCm / 100 );

} );
store.subscribe( s => {

	if ( s.snowfall !== snowfall.intensity ) snowfall.setIntensity( s.snowfall );

} );
// The URL says the depth, so a link or a reload opens the same scenario (spec F06: conditions
// that can be reproduced).
store.subscribe( s => {

	const url = new URL( location.href );
	if ( s.snowDepthCm ) url.searchParams.set( 'snow', String( s.snowDepthCm ) );
	else url.searchParams.delete( 'snow' );
	if ( s.snowfall !== 'off' ) url.searchParams.set( 'fall', s.snowfall );
	else url.searchParams.delete( 'fall' );
	if ( s.clearance ) url.searchParams.set( 'clear', '1' );
	else url.searchParams.delete( 'clear' );
	history.replaceState( null, '', url );

} );

// The virtual clearance (M06): the mask of the wide roadways, loaded beside the city, then the
// snow layer cut by it and walls of snow along its edges, while the scenario says so. Until it is
// in, nothing is cleared.
let clearanceMask: ClearanceMask | null = null;
let clearanceWalls: ClearanceWalls | null = null;
const clearedAt = ( x: number, z: number ) => !! clearanceMask && store.get().clearance && clearanceMask.clearedAt( x, z );
function applyClearance() {

	const on = store.get().clearance && !! clearanceMask && snowMethod === 'layer';
	snow.setClearanceMask( on ? clearanceMask : null );
	clearanceWalls?.setEnabled( on );

}

loadClearanceMask( { coords, site } ).then( mask => {

	clearanceMask = mask;
	clearanceWalls = createClearanceWalls( {
		mask, snow, scene,
		terrain: city.terrain as unknown as THREE.EventDispatcher<{ 'tiles-load-end': object }>,
		groundHeightAt: ( x, z ) => city.loadedGroundHeightAt( x, z ),
	} );
	applyClearance();

} ).catch( error => console.error( '仮想除雪のマスクを読み込めませんでした', error ) );
store.subscribe( ( s, previous ) => {

	if ( s.clearance === previous.clearance && s !== previous ) return;
	applyClearance();
	// The floor moves at once under someone standing in VR on a cleared road: take them with it.
	if ( s !== previous ) locomotion.settle();

} );

// ─── the view from above (PC) ───────────────────────────────────────────────
const controls = new OrbitControls( camera, renderer.domElement );
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 20;
controls.maxDistance = coords.extent * 2;
controls.screenSpacePanning = false;

// Over the crossing from the north-west, looking down toward the station's towers. (From the
// south-east, Shibuya Scramble Square, 230 m, stands in front of the crossing and hides it.)
camera.position.set( - 230, 190, - 250 );
controls.target.set( 0, 0, 0 );
controls.update();

// Keep the point looked at within the bounds (dragging could slide it off to where nothing is
// shown); the camera moves with it, so the view keeps its angle.
const outside = new THREE.Vector3();
function keepInBounds() {

	outside.copy( controls.target ).clamp( coords.bounds.min, coords.bounds.max ).sub( controls.target );
	if ( outside.lengthSq() === 0 ) return;
	controls.target.add( outside );
	camera.position.add( outside );

}

// Keep the camera above the ground. The ground under it is looked up a few times a second, the
// terrain's raycast being heavy.
const CAMERA_CLEARANCE = 2; // m
let groundUnderCamera = - Infinity;
let sinceGroundCheck = Infinity;
function keepAboveGround( dt: number ) {

	sinceGroundCheck += dt;
	if ( sinceGroundCheck >= 0.2 ) {

		sinceGroundCheck = 0;
		groundUnderCamera = city.groundHeightAt( camera.position.x, camera.position.z ) ?? - Infinity;

	}

	camera.position.y = Math.max( camera.position.y, groundUnderCamera + CAMERA_CLEARANCE );

}

// ─── VR ─────────────────────────────────────────────────────────────────────
function vrStartPose(): Pose {

	const { at, elevation, facing } = site.vrStart;
	const position = coords.toLocal( at[ 0 ], at[ 1 ], elevation );
	const toward = coords.toLocal( facing[ 0 ], facing[ 1 ], elevation ).sub( position );
	// Stand on the snow, not in it: deeper than eye height, the eyes would be under its surface,
	// which isn't drawn from below. From the known elevation, not a raycast: right after entering
	// only coarse tiles are in, and their surface can be meters off. M10 takes over from there.
	// On a cleared road, on the road.
	if ( ! clearedAt( position.x, position.z ) ) position.y += snow.currentDepthMeters();
	// The rig looks along -z (north) at yaw 0, and turns counterclockwise seen from above.
	return { position, yaw: Math.atan2( - toward.x, - toward.z ) };

}

// Where VR can be entered (a headset's browser), the tiles get the headset's memory budget, and
// the VR start point is loaded beforehand too, so the street isn't coarse on stepping in.
let vrCapable = false;
// Not on a phone: its browser may say VR can be entered, but VR there is no use, and the headset's
// memory budget and the start point loaded beforehand would only weigh it down.
initXREntry( {
	renderer, camera, rig, controls, startPose: vrStartPose, offer: ! touchUI,
	onSupported: () => {

		vrCapable = true;
		city.setCacheBudget( 'headset' );
		$( '#vr-hint' ).hidden = false;

	},
} );

// Walking in VR (M08), with the feet on the snow (M10).
const grounding = createSnowGrounding( { city, snow, clearedAt } );
const locomotion = createXRLocomotion( { renderer, camera, rig, grounding, bounds: coords.bounds, startPose: vrStartPose } );

// The depth in VR: A / B on the right controller, and a card over the left hand (M02).
const xrSnow = createXRSnowControl( { renderer, rig, store, currentDepthCm: () => snow.currentDepthMeters() * 100 } );

// ─── the view from the street, and comparing without snow (M07) ─────────────
const street = createStreetView( {
	camera, controls, canvas: renderer.domElement, grounding, bounds: coords.bounds,
	groundAtRay: ray => city.groundAtRay( ray ),
	stick: touchUI ? createTouchStick( $( '#stick-zone' ) ) : undefined,
} );

const viewButton = $<HTMLButtonElement>( '#view-toggle' );
const VIEW_HINTS = touchUI
	? { street: '左半分：押したまま動かして歩く・右半分：ドラッグで見回す・地面をタップでそこへ移動', above: '1本指で回す・2本指で動かす・ピンチで近づく' }
	: { street: 'ドラッグで見回す・W A S D（矢印キー）で歩く、Shift で速く・地面をクリックでそこへ移動', above: '左ドラッグで回す・右ドラッグで動かす・ホイールで近づく' };
function renderViewUI() {

	viewButton.textContent = street.active ? '上から見る' : '地上から見る';
	$( '#view-hint' ).textContent = street.active ? VIEW_HINTS.street : VIEW_HINTS.above;
	// The stick's zone shows on the street (style.css).
	document.body.classList.toggle( 'in-street', street.active );

}

viewButton.addEventListener( 'click', () => {

	if ( street.active ) street.leave();
	else street.enter();
	renderViewUI();
	// On a phone the menu covers much of the view, and the stick's half: out of the way.
	if ( touchUI ) setMenuOpen( false );

} );

// ─── the menu ───────────────────────────────────────────────────────────────
// A drawer from the left, opened and closed with ☰, on a PC and a phone. It starts open on a wide
// screen, to show what can be changed, and closed on a phone, to leave it the view. Esc closes it.
const panel = $( '#panel' );
const menuButton = $<HTMLButtonElement>( '#menu-toggle' );
function setMenuOpen( open: boolean ) {

	document.body.classList.toggle( 'menu-open', open );
	panel.inert = ! open;
	menuButton.setAttribute( 'aria-expanded', String( open ) );
	menuButton.setAttribute( 'aria-label', open ? 'メニューを閉じる' : 'メニューを開く' );

}

setMenuOpen( ! touchUI && window.innerWidth >= 700 );
menuButton.addEventListener( 'click', () => setMenuOpen( ! document.body.classList.contains( 'menu-open' ) ) );
window.addEventListener( 'keydown', e => {

	if ( e.code !== 'Escape' || ! document.body.classList.contains( 'menu-open' ) ) return;
	setMenuOpen( false );
	menuButton.focus();

} );

// Spec F06: the same view without snow, while the button or C is held. The snow jumps to 0 and
// back, and on the street the feet stay put, so the view doesn't move.
let comparing = false;
function compare( on: boolean ) {

	if ( on === comparing ) return;
	comparing = on;
	street.hold( on );
	snow.jumpToDepthMeters( on ? 0 : store.get().snowDepthCm / 100 );
	$( '#compare' ).setAttribute( 'aria-pressed', String( on ) );
	document.body.classList.toggle( 'comparing', on );

}

const compareButton = $<HTMLButtonElement>( '#compare' );
compareButton.addEventListener( 'pointerdown', e => {

	compareButton.setPointerCapture( e.pointerId );
	compare( true );

} );
for ( const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) compareButton.addEventListener( type, () => compare( false ) );
compareButton.addEventListener( 'keydown', e => {

	if ( e.code === 'Space' || e.code === 'Enter' ) {

		e.preventDefault();
		compare( true );

	}

} );
compareButton.addEventListener( 'keyup', () => compare( false ) );
window.addEventListener( 'keydown', e => {

	const t = e.target instanceof Element ? e.target : null;
	if ( e.code === 'KeyC' && ! e.repeat && ! t?.closest( 'input, select, textarea' ) && ! e.ctrlKey && ! e.metaKey && ! e.altKey ) compare( true );

} );
window.addEventListener( 'keyup', e => {

	if ( e.code === 'KeyC' ) compare( false );

} );
window.addEventListener( 'blur', () => compare( false ) );

// The view in the URL, so a link opens the same view (spec F06: conditions that can be
// reproduced). Read once on opening; written as the view moves, now and then.
{

	const view = params.get( 'view' )?.split( ',' );
	const n = view?.slice( 1 ).map( Number ) ?? [];
	if ( view?.[ 0 ] === 'o' && n.length === 6 && n.every( Number.isFinite ) ) {

		camera.position.set( n[ 0 ], n[ 1 ], n[ 2 ] );
		controls.target.set( n[ 3 ], n[ 4 ], n[ 5 ] );
		controls.update();

	} else if ( view?.[ 0 ] === 's' && n.length === 4 && n.every( Number.isFinite ) ) {

		street.standAt( n[ 0 ], n[ 1 ], n[ 2 ], n[ 3 ] );

	}

	renderViewUI();

}

const round = ( v: number ) => Math.round( v * 10 ) / 10;
let sinceViewURL = 0;
let lastView = '';
function keepViewInURL( dt: number ) {

	sinceViewURL += dt;
	if ( sinceViewURL < 0.5 || street.gliding || renderer.xr.isPresenting ) return;
	sinceViewURL = 0;
	const view = street.active
		? [ 's', round( street.feet.x ), round( street.feet.z ), Math.round( street.facing.yaw ), Math.round( street.facing.pitch ) ].join( ',' )
		: [ 'o', ...camera.position.toArray().map( round ), ...controls.target.toArray().map( round ) ].join( ',' );
	if ( view === lastView ) return;
	lastView = view;
	const url = new URL( location.href );
	url.searchParams.set( 'view', view );
	history.replaceState( null, '', url );

}

// The headset's view at the start point, roughly: eye height, field of view, resolution.
const XR_RESOLUTION = 1800; // px per eye, for picking the tiles' detail in VR
const EYE_HEIGHT = 1.6; // m
const startEye = new THREE.PerspectiveCamera( 100, 1, 0.1, 2e6 );
{

	const pose = vrStartPose();
	startEye.position.copy( pose.position ).setY( pose.position.y + EYE_HEIGHT );
	startEye.rotation.set( 0, pose.yaw, 0 );
	startEye.updateMatrixWorld();

}

// ─── the first load ─────────────────────────────────────────────────────────
// Until the first tiles are in, the view stays put: no dragging, no street, no VR, so nobody
// steps onto half-loaded, coarse ground. The snow's controls still work.
controls.enabled = false;
street.setEnabled( false );
viewButton.disabled = true;
const loadingBar = createLoadingBar( $( '#loading' ), () => {

	if ( ! street.active ) controls.enabled = true;
	street.setEnabled( true );
	viewButton.disabled = false;
	document.body.classList.add( 'loaded' ); // shows the VR button (style.css)

} );

// ─── status on screen ───────────────────────────────────────────────────────
// F01: say how loading goes, and say so when something fails, rather than leave the view blank.
let sinceStatus = Infinity;
function updateStatus( dt: number ) {

	sinceStatus += dt;
	if ( sinceStatus < 0.25 ) return;
	sinceStatus = 0;
	const s = city.status();
	loadingBar.update( 0.25, s.progress, s.settled );
	$( '#status-detail' ).textContent = `失敗 ${ s.failed }・メモリ不足で断った ${ s.refused }・メモリ ${ s.memoryMB } MB`;
	const errorBox = $( '#status-errors' );
	errorBox.hidden = s.errors.length === 0;
	errorBox.textContent = s.errors.join( '\n' );

}

$( '#bldg-kind' ).textContent = plainBuildings ? 'LOD2（テクスチャなし）' : `LOD2（テクスチャ ${ textureSize }px まで）`;
$( '#base-kind' ).textContent = BASE_MAPS[ baseMap ].label;
$( '#snow-method' ).textContent = snowMethod === 'lift' ? '地面を持ち上げる（案A）' : '雪の層を重ねる（案B）';

// The panel's depth slider and presets (M02). They set the store; the label above shows the snow
// as it moves there.
{

	const slider = $<HTMLInputElement>( '#snow-slider' );
	slider.max = String( MAX_DEPTH_CM );
	const presets = $( '#snow-presets' );
	const buttons = DEPTH_PRESETS_CM.map( cm => {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.textContent = `${ cm } cm`;
		button.addEventListener( 'click', () => store.set( { snowDepthCm: cm } ) );
		presets.append( button );
		return { cm, button };

	} );
	slider.addEventListener( 'input', () => store.set( { snowDepthCm: Number( slider.value ) } ) );
	// The falling snow's intensity (M05).
	const fallButtons = SNOWFALL_INTENSITIES.map( fall => {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.textContent = SNOWFALL_LABELS[ fall ];
		button.addEventListener( 'click', () => store.set( { snowfall: fall } ) );
		$( '#fall-presets' ).append( button );
		return { fall, button };

	} );
	store.subscribe( s => {

		for ( const { fall, button } of fallButtons ) button.setAttribute( 'aria-pressed', String( fall === s.snowfall ) );

	} );
	// The virtual clearance (M06): off / on. 'lift' has no layer to cut.
	const clearButtons = [ false, true ].map( on => {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.textContent = on ? '入' : '切';
		button.disabled = snowMethod !== 'layer';
		button.addEventListener( 'click', () => store.set( { clearance: on } ) );
		$( '#clear-presets' ).append( button );
		return { on, button };

	} );
	store.subscribe( s => {

		for ( const { on, button } of clearButtons ) button.setAttribute( 'aria-pressed', String( on === s.clearance ) );
		$( '#clear-note' ).hidden = ! s.clearance;

	} );
	store.subscribe( s => {

		slider.value = String( s.snowDepthCm );
		slider.setAttribute( 'aria-valuetext', `${ s.snowDepthCm } cm` );
		for ( const { cm, button } of buttons ) button.setAttribute( 'aria-pressed', String( cm === s.snowDepthCm ) );

	} );

}
// 重さを調べる (M09): the figures (perf-meter.ts), and switches to take PLATEAU or the snow out, or
// draw fewer pixels, to see which of them holds the frame back on this device. Not kept in the URL:
// they are for measuring, not part of a scenario.
const perfMeter = createPerfMeter( $( '#perf-figures' ), renderer, () => city.status().memoryMB );
{

	function choices<T>( group: string, options: { value: T, label: string }[], initial: T, apply: ( value: T ) => void ) {

		const buttons = options.map( ( { value, label } ) => {

			const button = document.createElement( 'button' );
			button.type = 'button';
			button.textContent = label;
			button.addEventListener( 'click', () => select( value ) );
			$( group ).append( button );
			return { value, button };

		} );
		function select( value: T ) {

			apply( value );
			for ( const b of buttons ) b.button.setAttribute( 'aria-pressed', String( b.value === value ) );

		}

		select( initial );

	}

	choices( '#perf-plateau', [ { value: true, label: '出す' }, { value: false, label: '消す' } ], true, on => city.setStructuresShown( on ) );
	choices( '#perf-snow', [ { value: true, label: '出す' }, { value: false, label: '消す' } ], true, on => {

		snow.setHidden( ! on );
		snowfall.setHidden( ! on );

	} );
	// Up to the screen's own (capped at 2, as at opening).
	const ratios = [ 1, 1.5, 2 ].filter( r => r <= DEFAULT_PIXEL_RATIO );
	if ( ! ratios.includes( DEFAULT_PIXEL_RATIO ) ) ratios.push( DEFAULT_PIXEL_RATIO );
	choices( '#perf-resolution', ratios.map( r => ( { value: r, label: `${ r }x` } ) ), DEFAULT_PIXEL_RATIO, r => {

		renderer.setPixelRatio( r );
		renderer.setSize( window.innerWidth, window.innerHeight );

	} );

}

// F06: the depth on screen at all times, said to be a scenario.
let shownLabel = '';
function updateSnowLabel() {

	const cm = Math.round( snow.currentDepthMeters() * 100 );
	const cleared = store.get().clearance && snowMethod === 'layer' ? '・車道を仮想除雪' : '';
	const label = comparing ? `${ cm } cm（比較中・雪なし）` : `${ cm } cm${ cleared }`;
	if ( label === shownLabel ) return;
	shownLabel = label;
	$( '#snow-depth' ).textContent = label;
	$( '#scenario-chip strong' ).textContent = label;

}

window.addEventListener( 'resize', () => {

	camera.aspect = window.innerWidth / window.innerHeight;
	camera.updateProjectionMatrix();
	renderer.setSize( window.innerWidth, window.innerHeight );

} );

// Handles for poking at the scene from the dev-tools console.
if ( import.meta.env.DEV ) Object.assign( window, { app: { renderer, scene, camera, rig, controls, coords, city, snow, grounding, store, street } } );

// Figures for measuring on a Quest, printed by the dev server (src/diagnostics/report.ts).
const reporter = createReporter( () => {

	const s = city.status();
	return {
		device: navigator.userAgent.includes( 'Quest' ) ? 'Quest' : 'other',
		buildings: plainBuildings ? 'plain' : `tex${ textureSize }`,
		snowCm: Math.round( snow.currentDepthMeters() * 100 ),
		snowMethod,
		clearance: store.get().clearance,
		wallTriangles: clearanceWalls?.triangles() ?? 0,
		memoryMB: s.memoryMB,
		refused: s.refused,
		failed: s.failed,
		settled: s.settled,
	};

}, renderer );

// ─── loop ───────────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const drawingBuffer = new THREE.Vector2();
const eyePosition = new THREE.Vector3();

renderer.setAnimationLoop( () => {

	const start = performance.now();
	const frameTime = clock.getDelta();
	const dt = Math.min( frameTime, 0.1 );
	const xr = renderer.xr;
	if ( xr.isPresenting ) {

		locomotion.update( dt );
		xrSnow.update( dt );

	} else if ( street.active ) {

		street.update( dt );
		// Leaving ends when the rise does: the button then offers the street again.
		if ( ! street.active ) renderViewUI();

	} else {

		controls.update();
		keepInBounds();
		keepAboveGround( dt );

	}

	keepViewInURL( dt );

	scene.updateMatrixWorld();
	const views: View[] = [];
	if ( xr.isPresenting ) {

		// The XR camera holds the head pose relative to the rig and has no parent, so its world
		// matrix would be near the origin and the tiles would load for the wrong place. Put it in
		// the world through the rig.
		const head = xr.getCamera();
		head.matrixWorld.multiplyMatrices( rig.matrixWorld, head.matrix );
		head.matrixWorldInverse.copy( head.matrixWorld ).invert();
		views.push( { camera: head, width: XR_RESOLUTION, height: XR_RESOLUTION } );

	} else {

		renderer.getDrawingBufferSize( drawingBuffer );
		views.push( { camera, width: drawingBuffer.x, height: drawingBuffer.y } );
		if ( vrCapable ) views.push( { camera: startEye, width: XR_RESOLUTION, height: XR_RESOLUTION } );

	}

	const t0 = performance.now();
	city.update( views );
	const t1 = performance.now();
	snow.update( dt ); // after the tiles' update: the layers follow the tiles shown this frame
	roofSnow.update();
	bridgeSnow.update();
	// Stood up once the first load is in, on ground of its finest elevation.
	if ( loadingBar.done ) clearanceWalls?.update( dt );
	// The eye: `camera` carries the headset's pose in VR too (as a child of the rig).
	snowfall.update( dt, camera.getWorldPosition( eyePosition ), xr.isPresenting ? XR_RESOLUTION : drawingBuffer.y || renderer.domElement.height );
	const t2 = performance.now();
	updateSnowLabel();
	updateStatus( dt );
	const t3 = performance.now();
	renderer.render( scene, camera );
	const t4 = performance.now();
	reporter.frame( frameTime );
	perfMeter.frame( frameTime, { tiles: t1 - t0, snow: t2 - t1, render: t4 - t3, other: t4 - start - ( t1 - t0 ) - ( t2 - t1 ) - ( t4 - t3 ) } );

} );
