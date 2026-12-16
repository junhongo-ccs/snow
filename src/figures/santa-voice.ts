import laughUrl from './sounds/santa-laugh.mp3?url';
import shineUrl from './sounds/star-shine.mp3?url';
import { BURST } from './santa-show';

// Santa's laugh as he is pressed, and a chime as the stars burst (the user, 2026-12-15), the page's
// only sounds: nothing plays until then. "Santa Claus Laugh" by Universfield and "Shine 11" by
// benkirb, Pixabay Content License (README, 音).
//
// Through Web Audio, not an <audio> element: it starts at once, starts over when pressed again, and
// a phone shows no player for it. Browsers let sound out only once the user has pressed something,
// so the output is opened at the first press; the files are fetched and decoded before, to be ready.

// `at`: s from the press; `skip`: s of silence at the file's head, left out; `volume`: of the file's own.
const LAUGH = { url: laughUrl, at: 0.2, skip: 0, volume: 0.6 }; // as the bubble begins to swell
// (santa-show.ts); the file's own was a little loud (the user, 2026-12-15)
const SHINE = { url: shineUrl, at: BURST, skip: 0.16, volume: 0.6 };

type Sound = typeof LAUGH;

export function createSantaVoice() {

	const buffers = new Map<Sound, AudioBuffer>();
	for ( const sound of [ LAUGH, SHINE ] ) {

		fetch( sound.url )
			.then( response => {

				if ( ! response.ok ) throw new Error( `HTTP ${ response.status }` );
				return response.arrayBuffer();

			} )
			.then( data => new OfflineAudioContext( 1, 1, 48000 ).decodeAudioData( data ) )
			.then( buffer => buffers.set( sound, buffer ) )
			.catch( error => console.error( 'サンタの音を読み込めませんでした', error ) );

	}

	let context: AudioContext | null = null;
	let playing: AudioBufferSourceNode[] = [];
	let muted = false;

	// From the start, cutting off the last ones. `stars`: they burst, and chime. A file that isn't
	// in yet is silent.
	function play( { stars }: { stars: boolean } ) {

		stop();
		if ( muted ) return;
		context ??= new AudioContext();
		// Suspended until allowed, and again by a phone that went to another app.
		if ( context.state !== 'running' ) context.resume().catch( () => {} );
		for ( const sound of stars ? [ LAUGH, SHINE ] : [ LAUGH ] ) {

			const buffer = buffers.get( sound );
			if ( ! buffer ) continue;
			const source = context.createBufferSource();
			const gain = context.createGain();
			source.buffer = buffer;
			gain.gain.value = sound.volume;
			source.connect( gain ).connect( context.destination );
			source.start( context.currentTime + sound.at, sound.skip );
			playing.push( source );

		}

	}

	function stop() {

		for ( const source of playing ) source.stop();
		playing = [];

	}

	// Muted, he laughs no more, from that moment; unmuted, from the next press.
	function setMuted( on: boolean ) {

		muted = on;
		if ( on ) stop();

	}

	function dispose() {

		context?.close();
		context = null;
		playing = [];

	}

	return { play, stop, setMuted, dispose };

}
