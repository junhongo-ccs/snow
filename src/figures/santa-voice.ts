import laughUrl from './sounds/santa-laugh.mp3?url';

// Santa's laugh as he is pressed (the user, 2026-12-15), the page's only sound: nothing plays until
// then. "Santa Claus Laugh" by Universfield, Pixabay Content License (README, 音).
//
// Through Web Audio, not an <audio> element: it starts at once, starts over when pressed again, and
// a phone shows no player for it. Browsers let sound out only once the user has pressed something,
// so the output is opened at the first press; the file is fetched and decoded before, to be ready.

const DELAY = 0.2; // s from the press, as the bubble begins to swell (santa-show.ts)
const VOLUME = 0.6; // of the file's own, which was a little loud (the user, 2026-12-15)

export function createSantaVoice() {

	let laugh: AudioBuffer | null = null;
	fetch( laughUrl )
		.then( response => {

			if ( ! response.ok ) throw new Error( `HTTP ${ response.status }` );
			return response.arrayBuffer();

		} )
		.then( data => new OfflineAudioContext( 1, 1, 48000 ).decodeAudioData( data ) )
		.then( buffer => ( laugh = buffer ) )
		.catch( error => console.error( 'サンタの声を読み込めませんでした', error ) );

	let context: AudioContext | null = null;
	let output: GainNode | null = null;
	let playing: AudioBufferSourceNode | null = null;

	// From the start, cutting off the last one. Silent if the file isn't in yet.
	function play() {

		if ( ! laugh ) return;
		if ( ! context || ! output ) {

			context = new AudioContext();
			output = context.createGain();
			output.gain.value = VOLUME;
			output.connect( context.destination );

		}

		// Suspended until allowed, and again by a phone that went to another app.
		if ( context.state !== 'running' ) context.resume().catch( () => {} );
		playing?.stop();
		playing = context.createBufferSource();
		playing.buffer = laugh;
		playing.connect( output );
		playing.start( context.currentTime + DELAY );

	}

	function dispose() {

		context?.close();
		context = null;
		output = null;
		playing = null;

	}

	return { play, dispose };

}
