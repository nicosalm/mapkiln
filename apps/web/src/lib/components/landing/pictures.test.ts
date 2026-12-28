import { describe, expect, it } from 'vitest';
import {
	CLIMATE_LATITUDES,
	editorStill,
	recordingOf,
	SHOWN_STYLES,
	type SlidePicture,
	slidePicture,
} from './pictures';

const KEPT = Object.values(
	import.meta.glob<string>('../../assets/landing/*.{webp,mp4}', {
		eager: true,
		query: '?url',
		import: 'default',
	}),
);
const SCHEMES = ['light', 'dark'] as const;
const PICTURES: SlidePicture[] = [
	'realms',
	'details',
	...CLIMATE_LATITUDES.map((degrees) => `climate-${degrees}` as const),
	...SHOWN_STYLES.map((style) => `styles-${style}` as const),
];

describe('the landing page’s pictures and recordings', () => {
	it('has a file for every slide in both themes, and keeps none that no slide shows', () => {
		const shown = SCHEMES.flatMap((scheme) => [
			editorStill(scheme),
			...PICTURES.flatMap((name) => {
				const { src, srcset = '' } = slidePicture(name, scheme, '100vw');
				expect(srcset).toContain(src);
				return srcset.split(', ').map((candidate) => candidate.split(' ')[0]);
			}),
			...(['editor', 'rivers', 'sharing'] as const).flatMap((name) =>
				Object.values(recordingOf(name, scheme)),
			),
		]);
		expect(new Set(shown).size).toBe(shown.length);
		expect(shown.toSorted()).toEqual(KEPT.toSorted());
	});
});
