import type { ContentPack } from './types';

export const fantasyPack: ContentPack = {
	id: 'builtin:fantasy',
	name: 'Fantasy',
	relief: [
		{
			id: 'mountains',
			label: 'Mountains',
			regionNoun: 'mountain range',
			peakM: 3_000,
			rampM: 25_000,
			ruggedness: 0.85,
			ridgeWavelengthM: 20_000,
			crests: 'sharp',
		},
		{
			id: 'hills',
			label: 'Hills',
			regionNoun: 'hills',
			peakM: 450,
			rampM: 25_000,
			ruggedness: 0.7,
			ridgeWavelengthM: 16_000,
			crests: 'rounded',
		},
	],
	cover: [
		{ id: 'forest', label: 'Forest', regionNoun: 'forest' },
		{ id: 'woodland', label: 'Woodland', regionNoun: 'woodland' },
		{ id: 'marsh', label: 'Marsh', regionNoun: 'marsh' },
	],
	watercourses: [{ id: 'river', label: 'River', noun: 'river' }],
};
