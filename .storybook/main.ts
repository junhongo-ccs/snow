import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineMain } from '@storybook/html-vite/node';

// The screen's parts without the 3D view, for seeing them on a PC and a phone (src/stories).
//   npm run storybook         http://localhost:6006/
//   npm run build-storybook   into dist/storybook/, published at /snow/storybook/ beside the page

// The page's own markup (index.html), for the stories to put on screen. A module of its own, as
// Storybook's dev server answers /index.html with its own page.
const PAGE_HTML = 'virtual:page-html';
const indexHtml = fileURLToPath( new URL( '../index.html', import.meta.url ) );
const pageHtml = {
	name: 'snow-page-html',
	resolveId: ( id: string ) => ( id === PAGE_HTML ? '\0' + PAGE_HTML : null ),
	load( id: string ) {

		if ( id !== '\0' + PAGE_HTML ) return null;
		this.addWatchFile( indexHtml );
		return `export default ${ JSON.stringify( readFileSync( indexHtml, 'utf8' ) ) };`;

	},
};

export default defineMain( {
	framework: '@storybook/html-vite',
	stories: [ '../src/stories/**/*.stories.ts' ],
	core: { disableTelemetry: true }, // nothing about this project sent to Storybook
	// The page's snowman in the tab, in place of Storybook's own (a favicon.svg here is taken up).
	staticDirs: [ { from: '../public/favicon.svg', to: '/favicon.svg' } ],
	viteFinal: async config => ( {
		...config,
		// Relative paths, so the build works under /snow/storybook/ (the project's own base is the page's).
		base: './',
		plugins: [ ...( config.plugins ?? [] ), pageHtml ],
	} ),
} );
