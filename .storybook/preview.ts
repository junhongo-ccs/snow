import type { Preview } from '@storybook/html';
import '../src/app/style.css';

// The page's own stylesheet; screen sizes for a PC and a phone, held upright only (nobody turns
// a phone sideways for this: specification.md, 2026-12-08); and a toolbar
// switch for the PC's UI or the phone's (body.touch-ui: the stick on the street, the touch hints).
const preview: Preview = {
	parameters: {
		layout: 'fullscreen',
		viewport: {
			options: {
				pc: { name: 'PC 1280×800', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
				phonePortrait: { name: 'スマホ縦 390×844', styles: { width: '390px', height: '844px' }, type: 'mobile' },
			},
		},
	},
	globalTypes: {
		ui: {
			description: 'PC の UI か、スマホの UI か',
			toolbar: {
				title: 'UI',
				items: [ { value: 'pc', title: 'PC' }, { value: 'touch', title: 'スマホ' } ],
				dynamicTitle: true,
			},
		},
	},
	initialGlobals: { ui: 'pc' },
};

export default preview;
