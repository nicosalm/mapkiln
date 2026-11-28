// Cross-browser determinism (PLAN §1): Chromium, Firefox and WebKit must derive exactly the
// scene the golden records, its labels set in faces read in that browser. Run with
// `pnpm test:browsers`.
import { type FACE_FILES, loadFaces } from '@map/text';
import italic from '@map/text/fonts/KilnSans-Italic.ttf?url';
import medium from '@map/text/fonts/KilnSans-Medium.ttf?url';
import regular from '@map/text/fonts/KilnSans-Regular.ttf?url';
import semibold from '@map/text/fonts/KilnSans-SemiBold.ttf?url';
import { describe, expect, it } from 'vitest';
import golden from '../goldens/archipelago.json';
import { archipelagoGolden } from './goldens';

const URLS: Record<keyof typeof FACE_FILES, string> = {
	'kiln-sans-regular': regular,
	'kiln-sans-medium': medium,
	'kiln-sans-semibold': semibold,
	'kiln-sans-italic': italic,
};

describe('scene goldens in this browser', () => {
	it('archipelago matches its golden', async () => {
		const faces = await loadFaces(async (id) => (await fetch(URLS[id])).arrayBuffer());
		expect(archipelagoGolden(faces)).toEqual(golden);
	});
});
