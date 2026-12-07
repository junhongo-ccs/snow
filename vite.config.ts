import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR needs HTTPS off localhost (opening the dev server from a Quest on the LAN):
//   npm run dev:https
export default defineConfig( ( { mode } ) => ( {
	plugins: mode === 'https' ? [ basicSsl() ] : [],
	server: { host: mode === 'https' },
} ) );
