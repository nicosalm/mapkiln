// Cross-browser determinism (PLAN §1): Chromium, Firefox and WebKit must derive exactly the
// scene the golden records, its labels set in faces read in that browser. Run with
// `pnpm test:browsers`.
import { loadFaces, TYPEFACE_FILES } from '@map/text';
import italic from '@map/text/fonts/KilnSans-Italic.ttf?url';
import medium from '@map/text/fonts/KilnSans-Medium.ttf?url';
import regular from '@map/text/fonts/KilnSans-Regular.ttf?url';
import semibold from '@map/text/fonts/KilnSans-SemiBold.ttf?url';
import { describe, expect, it } from 'vitest';
import golden from '../goldens/archipelago.json';
import { archipelagoGolden } from './goldens';

/** Each file of the typeface the golden's names are set in, as Vite serves it. */
const URLS: Record<string, string> = {
	[TYPEFACE_FILES.sans.regular]: regular,
	[TYPEFACE_FILES.sans.medium]: medium,
	[TYPEFACE_FILES.sans.semibold]: semibold,
	[TYPEFACE_FILES.sans.italic]: italic,
};

describe('scene goldens in this browser', () => {
	it('archipelago matches its golden', async () => {
		const faces = await loadFaces(
			async (file) => (await fetch(URLS[file] ?? file)).arrayBuffer(),
			['sans'],
		);
		expect(archipelagoGolden(faces)).toEqual(golden);
	});
});
