import { defineConfig, type Plugin } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// The page on a Quest has no dev tools to read, so in development it posts its figures (FPS,
// tile memory...) here every few seconds, and they are printed in the dev server's output
// (src/diagnostics/report.ts).
function metricsLog(): Plugin {

	return {
		name: 'snow-metrics-log',
		configureServer( server ) {

			server.middlewares.use( '/__metrics', ( req, res ) => {

				let body = '';
				req.on( 'data', chunk => ( body += chunk ) );
				req.on( 'end', () => {

					console.log( `[metrics] ${ new Date().toLocaleTimeString( 'ja-JP' ) } ${ body }` );
					res.statusCode = 204;
					res.end();

				} );

			} );

		},
	};

}

// WebXR needs HTTPS off localhost (opening the dev server from a Quest on the LAN):
//   npm run dev:https
export default defineConfig( ( { mode } ) => ( {
	// GitHub Pages serves the site under /snow/ (.github/workflows/deploy.yml sets GITHUB_PAGES).
	base: process.env.GITHUB_PAGES ? '/snow/' : '/',
	plugins: [ metricsLog(), ...( mode === 'https' ? [ basicSsl() ] : [] ) ],
	server: { host: mode === 'https' },
} ) );
