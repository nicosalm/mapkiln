import type { ContentPack } from './types';

export const fantasyPack: ContentPack = {
	id: 'builtin:fantasy',
	name: 'Fantasy',
	surface: { landmass: 'land', lake: 'lake', sea: 'sea' },
	relief: [
		{ id: 'mountains', label: 'Mountains', regionNoun: 'mountain range', level: 1 },
		{ id: 'hills', label: 'Hills', regionNoun: 'hills', level: 0.5 },
		{ id: 'lowland', label: 'Lowland', regionNoun: 'lowland', level: 0, basinM: 200 },
	],
	cover: [
		{ id: 'forest', label: 'Forest', regionNoun: 'forest', maxHeightM: 1_500 },
		{ id: 'woodland', label: 'Woodland', regionNoun: 'woodland', maxHeightM: 1_200 },
	],
	watercourses: [{ id: 'river', label: 'River', noun: 'river' }],
	zones: [{ id: 'area', label: 'Area', noun: 'area' }],
	polities: [{ id: 'realm', label: 'Realm', noun: 'realm', plural: 'realms' }],
	points: {
		label: 'Settlement',
		noun: 'settlement',
		classes: [
			{ id: 'village', label: 'Village', noun: 'village', kind: 'settlement' },
			{ id: 'town', label: 'Town', noun: 'town', kind: 'settlement' },
			{ id: 'city', label: 'City', noun: 'city', kind: 'settlement' },
			{ id: 'capital', label: 'Capital', noun: 'capital', kind: 'settlement' },
			{ id: 'landmark', label: 'Landmark', noun: 'landmark', kind: 'site' },
		],
	},
	routes: {
		label: 'Road',
		noun: 'road',
		plural: 'roads',
		classes: [
			{ id: 'road', label: 'Road', noun: 'road', profile: 'road' },
			{ id: 'trail', label: 'Trail', noun: 'trail', profile: 'trail' },
		],
	},
	starter: {
		range: 'mountains',
		hills: 'hills',
		forest: 'forest',
		grove: 'woodland',
		basin: 'lowland',
	},
};
