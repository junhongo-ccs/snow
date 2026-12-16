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
import { createScenarioStore } from '../domain/snow/scenario-store';
import { createXRSnowControl } from '../xr/xr-snow-control';
import { createXRHandPanel } from '../xr/xr-hand-panel';
import { panelContent } from '../xr/hand-panel-face';
import { addRoofSnow } from '../domain/snow/roof-snow';
import { createStreetView } from '../experience/street-view';
import { createWalls } from '../experience/walls';
import { createTouchStick } from '../experience/touch-stick';
import { createChoiceGroup } from '../ui/choice-group';
import { createSnowControls, showHeight } from '../ui/snow-controls';
import { createMenu } from '../ui/menu';
import { VIEW_LABELS, showHowTo, type ViewKind } from '../ui/view-hints';
import { fillLoadingTips } from '../ui/loading-tips';
import { foldCreditsIntoMenu } from '../ui/credits';
import { createMuteButton, saveMuted, savedMuted } from '../ui/mute-button';
import { createLoadingBar } from './loading-bar';
import { createSnowfall } from '../rendering/snowfall-effect';
import { DEPTH_PRESETS_CM, SANTA_COMES_OVER_CM, snowfallIntensity } from '../domain/snow/scenario-store';
import { createClearanceWalls, loadClearanceMask, type ClearanceMask, type ClearanceWalls } from '../domain/snow/clearance-mask';
import { createHachiko } from '../figures/hachiko';
import { createSanta } from '../figures/santa';
import { createSantaGreeting } from '../figures/santa-greeting';
import { createOrbitGlide } from '../experience/orbit-glide';
import { createAboveRoofs } from '../experience/above-roofs';
import { createAboveKeys } from '../experience/above-keys';
import { drawRadar, radarFrom, radarWords } from '../ui/santa-radar';
import './style.css';

// 渋谷 on a PC and in a Quest's browser, with an even layer of snow (M03) whose depth is set on
// the panel's slider or with A / B in VR (M02). The page wires the parts together: what to load
// is M01's (src/data), the snow and the scenario src/domain/snow, VR src/xr.
//   ?snow=<cm>            the snow's depth, 0–300 (default 300); kept up to date as it changes
//   ?fall=1|0             snow falling, harder the deeper the snow (default 1); kept up to date too
//                         (older links' ?fall=low|medium|high open with it falling)
//   ?clear=1|0            the wide roadways cleared of snow, virtually (M06; default 1); kept up to
//                         date too
//   ?snowMethod=lift|layer how the snow is drawn (snow-surface.ts; Gate G2 compares the two)
//   ?view=o,x,y,z,tx,ty,tz  the view from above: camera and the point it looks at (scene meters)
//   ?view=s,x,z,yaw,pitch   the view from the street: where, and which way (degrees)
//                         (both kept up to date as the view moves, spec F06)
//   ?base=photo|pale|std  the map over the ground (default: the aerial photo)
//   ?bldg=plain           untextured LOD2 buildings, to compare their weight (Gate G1)
//   ?tex=<px>             the textured buildings' largest texture side (default 1024, a phone 512;
//                         the data's own is 4096, which doesn't fit in memory)
//   ?town=lite|full       the light tiles, the whole town loaded at once (a phone's default), or
//                         PLATEAU's own, loaded as the view needs them (the others')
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
if ( touchUI ) {

	document.body.classList.add( 'touch-ui' );
	// On a phone the credits go into the menu, folded, not over the view (src/ui/credits.ts).
	foldCreditsIntoMenu();

}

// ─── renderer / scene ───────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer( { antialias: true, logarithmicDepthBuffer: true } );
renderer.setPixelRatio( Math.min( window.devicePixelRatio, 2 ) );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.xr.enabled = true;
document.body.appendChild( renderer.domElement );

// A right drag turns the view, and ended in the browser's menu (the user, 2026-12-16): OrbitControls
// keeps it away only while it is enabled, not on the street. None for a right press that began on
// the view, or the loading window over it, wherever it is let go; on the panel and the credits'
// links the menu still opens.
const onView = ( e: Event ) => e.target === renderer.domElement || ( e.target instanceof Element && !! e.target.closest( '#loading' ) );
let rightPressOnView = false;
window.addEventListener( 'pointerdown', e => ( rightPressOnView = e.button === 2 && onView( e ) ), true );
window.addEventListener( 'contextmenu', e => {

	if ( rightPressOnView || onView( e ) ) e.preventDefault();
	rightPressOnView = false;

} );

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
// A phone gets the town made light beforehand (public/town-lite), all of it at once. With PLATEAU's
// own tiles an iPhone closed the page, while loading and on moving on (the user, 2026-12-16), and
// each look round loaded more.
const askedTown = params.get( 'town' );
const lightTown = ! plainBuildings && ( askedTown === 'lite' || ( touchUI && askedTown !== 'full' ) );
const halfFloatGround = ! renderer.extensions.has( 'OES_texture_float_linear' ); // terrain.ts
const city = createCityData( { site, coords, baseMap, plainBuildings, textureSize, structuresAtOnce: touchUI ? 1 : undefined, lightTown, halfFloatGround } );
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

// ─── figures (src/figures) ──────────────────────────────────────────────────
// 忠犬ハチ公像 where it stands, for the snow to bury: the depth against something real. And Santa
// on a roof's edge, on its snow, a different roof each time.
const hachiko = createHachiko( { scene, coords, city, groundElevation: site.groundElevation } );
const santa = createSanta( { scene, city, roofSnow } );
// He comes with the snow and goes with it, by its height as drawn; his roof is kept (santa.ts).
function keepSantaToSnow() {

	const here = Math.round( snow.currentDepthMeters() * 100 ) > SANTA_COMES_OVER_CM;
	if ( here === santa.here ) return;
	santa.setHere( here );
	if ( ! here ) greeting.stop();
	for ( const sel of [ '#santa-button', '#santa-retry' ] ) $<HTMLButtonElement>( sel ).disabled = ! here;

}

// He picks his roof from the tiles shown once the first load is in; if none will do yet, he tries
// again now and then, a few times.
const SANTA_TRIES = 5;
let santaTries = 0;
let sinceSantaTry = Infinity;
function seatSanta( dt: number ) {

	sinceSantaTry += dt;
	if ( santa.seated || santaTries >= SANTA_TRIES || sinceSantaTry < 3 ) return;
	sinceSantaTry = 0;
	santaTries ++;
	if ( ! santa.sitDown() && santaTries === SANTA_TRIES ) console.info( 'サンタが座れる屋上のへりが見つかりませんでした' );

}

// "メリークリスマス" over him, a hop and stars, when he is pressed from within 30 m
// (santa-greeting.ts): clicked or tapped on a page, the right hand's ray and trigger in VR (the
// hand panel, below).
const greeting = createSantaGreeting( { scene, where: () => santa.where(), setPose: pose => santa.setPose( pose ) } );
const santaPointer = greeting.watchPointer( { canvas: renderer.domElement, camera, enabled: () => ! renderer.xr.isPresenting } );
const greetingEye = new THREE.Vector3();
// His sound, off and on, as it was left last time (src/ui/mute-button.ts).
const muteButton = createMuteButton( $( '#mute-button' ), setMuted );
function setMuted( muted: boolean ) {

	greeting.setMuted( muted );
	muteButton.setMuted( muted );
	saveMuted( muted );

}

setMuted( savedMuted() );

// 再挑戦: Santa on another roof, and the user back at once where the page opens (VR: where it
// starts), to look for him again (the user, 2026-12-15: "瞬時に出発地点に戻す"; left in front of
// him, the view was of an empty roof). The radar shows the new place by itself.
function startOver() {

	if ( santa.sitElsewhere() ) greeting.stop();
	if ( renderer.xr.isPresenting ) locomotion.arrive( vrStartPose() );
	else {

		street.quit();
		aboveKeys.stop();
		orbitGlide.stop();
		aboveRoofs.reset();
		viewFromStart();
		renderViewUI();

	}

}

// ─── the scenario (M02) ─────────────────────────────────────────────────────
// The slider and the Quest's buttons set the depth here; the snow follows it smoothly. The page
// opens with the URL's depth already in place, not rising to it; without one, as 豪雪 from the
// first look: the deepest snow, falling, the wide roads cleared (the user, 2026-12-16).
const START = { snow: '300', fall: '1', clear: '1' };
const asked = ( name: keyof typeof START ) => params.get( name ) ?? START[ name ];
const store = createScenarioStore( {
	snowDepthCm: Number( asked( 'snow' ) ) || 0,
	snowing: ! [ '', '0', 'off' ].includes( asked( 'fall' ) ),
	clearance: asked( 'clear' ) === '1',
} );
snow.jumpToDepthMeters( store.get().snowDepthCm / 100 );
store.subscribe( ( s, previous ) => {

	if ( s === previous || s.snowDepthCm !== previous.snowDepthCm ) snow.setTargetDepthMeters( s.snowDepthCm / 100 );

} );
store.subscribe( s => {

	// How hard follows the depth (scenario-store.ts).
	const intensity = snowfallIntensity( s );
	if ( intensity !== snowfall.intensity ) snowfall.setIntensity( intensity );

} );
// The URL says the depth, so a link or a reload opens the same scenario (spec F06: conditions
// that can be reproduced). All of it, off too: what is left out opens as START.
store.subscribe( s => {

	const url = new URL( location.href );
	url.searchParams.set( 'snow', String( s.snowDepthCm ) );
	url.searchParams.set( 'fall', s.snowing ? '1' : '0' );
	url.searchParams.set( 'clear', s.clearance ? '1' : '0' );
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
const NEAREST = 20; // m to the point looked at
controls.minDistance = NEAREST;
controls.maxDistance = coords.extent * 2;
controls.screenSpacePanning = false;
// As a map, as naisui-3d's PLATEAU version: the left button grabs the town and slides it level, the
// right turns it (up and down: how steeply it is looked down on). Turning round the crossing on the
// left button, a small drag swung it round (the user, 2026-12-09). A phone keeps one finger to
// turn and two to move, as naisui-3d's other version.
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };

// Right over the middle of the crossing, facing as VR starts (north-west, toward Center-gai) and
// looking down, so the first 下りる, straight down, stands the user where VR starts (the user,
// 2026-12-09: "初期位置は交差点の真ん中"). It was 340 m north-west of it, looking at it, which was
// wider, but going down from there missed the crossing.
const START_HEIGHT = 190; // m
const START_PITCH = 50 * Math.PI / 180; // looking down
function viewFromStart() {

	// What is left of a drag, spent before the view is set, or it would slide on from there.
	controls.enableDamping = false;
	controls.update();
	controls.enableDamping = true;
	allowNear( false );
	const { at, facing } = site.vrStart;
	const toward = coords.toLocal( facing[ 0 ], facing[ 1 ], 0 ).sub( coords.toLocal( at[ 0 ], at[ 1 ], 0 ) ).setY( 0 ).normalize();
	camera.position.set( 0, START_HEIGHT, 0 );
	controls.target.copy( toward.multiplyScalar( START_HEIGHT / Math.tan( START_PITCH ) ) );
	controls.enabled = true;
	controls.update();

}


// 降参 goes nearer than NEAREST, up to Santa's face (below). From there the orbit may stay as near,
// and draws back faster, a wheel's click being a share of the distance; once it is as far off as
// NEAREST again, the town's own limits are back.
const NEAREST_SANTA = 1; // m
const ZOOM_NEAR_SANTA = 3; // times the orbit's own
function allowNear( near: boolean ) {

	controls.minDistance = near ? NEAREST_SANTA : NEAREST;
	controls.zoomSpeed = near ? ZOOM_NEAR_SANTA : 1;

}

function endNear() {

	if ( controls.minDistance < NEAREST && camera.position.distanceTo( controls.target ) >= NEAREST ) allowNear( false );

}

viewFromStart();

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
// The first load's cards say how to move here: in a headset, as in VR.
fillLoadingTips( isQuest ? 'vr' : touchUI ? 'touch' : 'pc' );
// Not on a phone: its browser may say VR can be entered, but VR there is no use, and the headset's
// memory budget and the start point loaded beforehand would only weigh it down.
initXREntry( {
	renderer, camera, rig, controls, startPose: vrStartPose, offer: ! touchUI,
	onSupported: () => {

		vrCapable = true;
		city.setCacheBudget( 'headset' );
		document.body.classList.add( 'headset' ); // only ENTER VR on the page (style.css)
		fillLoadingTips( 'vr' );

	},
} );

// Walking in VR (M08), with the feet on the snow (M10).
const grounding = createSnowGrounding( { city, snow, clearedAt } );
const locomotion = createXRLocomotion( { renderer, camera, rig, grounding, bounds: coords.bounds, startPose: vrStartPose } );

// The snow in VR: A / B on the right controller, X / Y on the left (M02, M05, M06).
const xrSnow = createXRSnowControl( { renderer, store } );

// The panel on the left hand, pressed with the right hand's ray (xr-hand-panel.ts).
const xrPanel = createXRHandPanel( {
	renderer, rig,
	content: panelContent( document, DEPTH_PRESETS_CM ),
	read: () => {

		const at = santa.where();
		return {
			cm: Math.round( snow.currentDepthMeters() * 100 ),
			targetCm: Math.round( store.get().snowDepthCm ),
			santa: santa.seated,
			radar: at && radarFrom( camera, at.middle ),
		};

	},
	onPreset: cm => store.set( { snowDepthCm: cm } ),
	onView: view => locomotion.arrive( vrPoseHere( view === 'street' ? 0 : VR_RISE ) ),
	onSanta: () => {

		const at = santa.where();
		if ( at ) locomotion.arrive( vrSantaPose( at ) );

	},
	onRetry: startOver,
	figure: {
		hit: ray => greeting.hit( ray, camera.getWorldPosition( greetingEye ) ),
		onPoint: on => santa.setLit( on ),
		onPress: () => greeting.greet(),
	},
} );

// 上空へ・下りる in VR: up or down where the user is, facing the same way, as on a PC (the user,
// 2026-12-09: "その場の空中や地上へ"; VR starts in the crossing's middle). Down on the top of what
// is under the head: the snow, or a roof's.
const VR_RISE = 60; // m over the floor, for 上空へ
const headAt = new THREE.Vector3(), headLook = new THREE.Vector3();
function vrPoseHere( above: number ): Pose {

	camera.getWorldPosition( headAt );
	camera.getWorldDirection( headLook );
	const floor = grounding.floor( grounding.measure( headAt.x, 5000, headAt.z ) );
	const feet = Number.isFinite( floor ) ? floor : rig.position.y;
	return { position: headAt.clone().setY( feet + above ), yaw: Math.atan2( - headLook.x, - headLook.z ) };

}

// Where 降参（サンタの場所へ） goes: in the air right in front of Santa, about as high as his face
// (the user, 2026-12-15: "サンタの目の前でいい", 2 m out of 1, 2 and 3 seen side by side). It was 22 m
// off and 30° over him, 6 m in VR, and there another building stood in between for about half of
// the roofs he sits on.
const SANTA_DISTANCE = 2; // m
const SANTA_LOOK_AT = 0.75; // m over his seat: his chest, the bubble over his head in view too
const SANTA_EYE = 1; // m over his seat
function inFrontOfSanta( { seat, facing }: { seat: THREE.Vector3, facing: THREE.Vector3 } ) {

	return {
		eye: seat.clone().addScaledVector( facing, SANTA_DISTANCE ).setY( seat.y + SANTA_EYE ),
		lookAt: seat.clone().setY( seat.y + SANTA_LOOK_AT ),
	};

}

function vrSantaPose( at: { seat: THREE.Vector3, facing: THREE.Vector3 } ): Pose {

	const { eye } = inFrontOfSanta( at );
	return { position: eye.setY( eye.y - EYE_HEIGHT ), yaw: Math.atan2( at.facing.x, at.facing.z ) };

}

// ─── the view from the street (M07) ─────────────────────────────────────────
const street = createStreetView( {
	camera, controls, canvas: renderer.domElement, grounding, bounds: coords.bounds,
	walls: createWalls( () => city.structureMeshes() ),
	groundAtRay: ray => city.groundAtRay( ray ),
	stick: touchUI ? createTouchStick( $( '#stick-zone' ) ) : undefined,
	ignoreClick: e => santaPointer.hits( e ), // a click on Santa greets, and doesn't walk to his roof
} );

// W A S D over the town, from above (above-keys.ts).
const aboveKeys = createAboveKeys( {
	camera, controls, bounds: coords.bounds,
	taking: () => ! street.active && ! orbitGlide.gliding && ! renderer.xr.isPresenting,
} );

// And over the roofs in its way (above-roofs.ts), their snow too. In front of Santa, 2 m from his
// roof's edge and 1 m over it, it may stay as near.
const aboveRoofs = createAboveRoofs( {
	camera, controls, bounds: coords.bounds,
	meshes: () => city.structureMeshes(),
	margin: () => {

		const [ over, aside ] = controls.minDistance < NEAREST ? [ 0.3, 0.3 ] : [ CAMERA_CLEARANCE, 1 ];
		return { over: over + snow.currentDepthMeters(), aside };

	},
} );

// ─── the menu (src/ui/menu.ts) ──────────────────────────────────────────────
// It starts open on a wide screen, to show what can be changed, and closed on a phone, to leave it
// the view.
const menu = createMenu( { panel: $( '#panel' ), button: $<HTMLButtonElement>( '#menu-toggle' ) } );
menu.setOpen( ! touchUI && window.innerWidth >= 700 );

// The switch: 上空へ | 下りる, an elevator straight up and down (street-view.ts), the one pressed
// being where the user is, or is going (going up, it shows 上空 at once).
const viewSwitch = createChoiceGroup<ViewKind>( $( '#view-presets' ), [
	{ value: 'above', label: VIEW_LABELS.above }, { value: 'street', label: VIEW_LABELS.street },
], view => {

	if ( view === street.heading || orbitGlide.gliding ) return;
	aboveKeys.stop();
	if ( view === 'street' ) street.enter();
	else street.leave();
	renderViewUI();
	// On a phone the menu covers much of the view, and the stick's half: out of the way.
	if ( touchUI ) menu.setOpen( false );

} );
// 降参（サンタの場所へ）: the view from above, glided to right in front of Santa. Shown once he sits (the loop), so the button also says he is out there: he is
// small and hard to find, and it could seem he wasn't placed at all (the user, 2026-12-09).
const orbitGlide = createOrbitGlide( { camera, controls } );
const santaPart = $( '#santa-part' );
$( '#santa-button' ).addEventListener( 'click', () => {

	const at = santa.where();
	if ( ! at ) return;
	const { eye, lookAt } = inFrontOfSanta( at );
	if ( street.active ) street.quit();
	aboveKeys.stop();
	allowNear( true );
	orbitGlide.to( eye, lookAt );
	renderViewUI();
	if ( touchUI ) menu.setOpen( false );

} );
// iOS Safari shows :active (the pressed blue, style.css) only on what listens for touches.
$( '#santa-button' ).addEventListener( 'touchstart', () => {}, { passive: true } );
$( '#santa-retry' ).addEventListener( 'click', startOver );
$( '#santa-retry' ).addEventListener( 'touchstart', () => {}, { passive: true } );

// サンタレーダー, above it: Santa from the camera, its top the way the view faces (the user,
// 2026-12-09). Redrawn ten times a second while it shows.
const radarCanvas = $<HTMLCanvasElement>( '#santa-radar' );
const radarContext = radarCanvas.getContext( '2d' )!;
const radarDistance = $( '#santa-distance' );
let sinceRadar = Infinity;
function updateRadar( dt: number ) {

	sinceRadar += dt;
	if ( sinceRadar < 0.1 || santaPart.hidden || renderer.xr.isPresenting ) return;
	const at = santa.where(); // null: away, without snow
	sinceRadar = 0;
	const size = radarCanvas.clientWidth, ratio = devicePixelRatio;
	if ( radarCanvas.width !== Math.round( size * ratio ) ) radarCanvas.width = radarCanvas.height = Math.round( size * ratio );
	const radar = at && radarFrom( camera, at.middle );
	const css = getComputedStyle( document.documentElement );
	radarContext.setTransform( ratio, 0, 0, ratio, 0, 0 );
	radarContext.clearRect( 0, 0, size, size );
	drawRadar( radarContext, size / 2, size / 2, size / 2, radar, {
		line: css.getPropertyValue( '--line' ).trim(),
		text: css.getPropertyValue( '--text' ).trim(),
		background: '#161c24', // the menu's, under its 0.9 (--panel-bg)
	} );
	radarDistance.textContent = radarWords( radar );

}

function renderViewUI() {

	const heading = street.heading;
	viewSwitch.setPressed( heading );
	showHowTo( touchUI ? 'touch' : 'pc', heading );
	// The stick's zone shows on the street (style.css).
	document.body.classList.toggle( 'in-street', heading === 'street' );

}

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
	if ( sinceViewURL < 0.5 || street.gliding || orbitGlide.gliding || renderer.xr.isPresenting ) return;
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
// steps onto half-loaded, coarse ground. The loading window lies over the menu, locked too.
controls.enabled = false;
street.setEnabled( false );
viewSwitch.setDisabled( true );
menu.setLocked( true );
$( '#mute-button' ).inert = true;
const loadingBar = createLoadingBar( $( '#loading' ), () => {

	menu.setLocked( false );
	$( '#mute-button' ).inert = false;
	if ( ! street.active ) controls.enabled = true;
	street.setEnabled( true );
	viewSwitch.setDisabled( false );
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
	loadingBar.update( 0.25, s.progress, s.settled, s.missing );
	const errorBox = $( '#status-errors' );
	errorBox.hidden = s.errors.length === 0;
	errorBox.textContent = s.errors.join( '\n' );

}

// The menu's snow controls (src/ui/snow-controls.ts): they set the store and show it. Falling snow
// is off / on, how hard following the height (scenario-store.ts); the clearance needs 'layer' (M06).
{

	const snowControls = createSnowControls( {
		onDepth: cm => store.set( { snowDepthCm: cm } ),
		onSnowing: on => store.set( { snowing: on } ),
		onClearance: on => store.set( { clearance: on } ),
	} );
	snowControls.setClearanceDisabled( snowMethod !== 'layer' );
	store.subscribe( s => snowControls.show( s ) );

}

// F06: the snow's height on screen at all times: beside the slider, and beside ☰ while the menu is
// closed. The rest of the scenario shows in the pressed buttons.
let shownCm = - 1;
function updateSnowLabel() {

	const cm = Math.round( snow.currentDepthMeters() * 100 );
	if ( cm === shownCm ) return;
	shownCm = cm;
	showHeight( cm );

}

window.addEventListener( 'resize', () => {

	camera.aspect = window.innerWidth / window.innerHeight;
	camera.updateProjectionMatrix();
	renderer.setSize( window.innerWidth, window.innerHeight );

} );

// Handles for poking at the scene from the dev-tools console.
if ( import.meta.env.DEV ) Object.assign( window, { app: { renderer, scene, camera, rig, controls, coords, city, snow, grounding, store, street, santa, aboveKeys, aboveRoofs } } );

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

	const frameTime = clock.getDelta();
	const dt = Math.min( frameTime, 0.1 );
	const xr = renderer.xr;
	if ( xr.isPresenting || street.active || orbitGlide.gliding ) aboveRoofs.reset();
	if ( xr.isPresenting ) {

		locomotion.update( dt );
		xrSnow.update( dt );
		xrPanel.update( dt );

	} else if ( street.active ) {

		street.update( dt );
		// Leaving ends when the rise does: the button then offers the street again.
		if ( ! street.active ) renderViewUI();

	} else if ( orbitGlide.gliding ) {

		orbitGlide.update( dt );

	} else {

		aboveKeys.update( dt );
		controls.update();
		endNear();
		keepInBounds();
		keepAboveGround( dt );
		aboveRoofs.update( dt );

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

	city.update( views );
	snow.update( dt ); // after the tiles' update: the layers follow the tiles shown this frame
	roofSnow.update();
	bridgeSnow.update();
	hachiko.update( dt );
	if ( loadingBar.done ) seatSanta( dt );
	keepSantaToSnow();
	santa.update();
	if ( santa.seated && santaPart.hidden ) santaPart.hidden = false;
	const viewportHeight = xr.isPresenting ? XR_RESOLUTION : drawingBuffer.y || renderer.domElement.height;
	greeting.update( dt, camera.getWorldPosition( greetingEye ), viewportHeight );
	if ( ! xr.isPresenting ) santaPointer.update();
	updateRadar( dt );
	// Stood up once the first load is in, on ground of its finest elevation.
	if ( loadingBar.done ) clearanceWalls?.update( dt );
	// The eye: `camera` carries the headset's pose in VR too (as a child of the rig).
	snowfall.update( dt, camera.getWorldPosition( eyePosition ), viewportHeight, xr.isPresenting );
	updateSnowLabel();
	updateStatus( dt );
	renderer.render( scene, camera );
	reporter.frame( frameTime );

} );
