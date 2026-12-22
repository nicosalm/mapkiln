import type { ContentPack } from './types';

export const fantasyPack: ContentPack = {
	id: 'builtin:fantasy',
	name: 'Fantasy',
	surface: { landmass: 'land', lake: 'lake', sea: 'sea' },
	relief: [
		{ id: 'mountains', label: 'Mountains', regionNoun: 'mountain range', level: 1 },
		{ id: 'hills', label: 'Hills', regionNoun: 'hills', level: 0.5 },
		{ id: 'plateau', label: 'Plateau', regionNoun: 'plateau', level: 0, tableM: 1_000 },
		{ id: 'lowland', label: 'Lowland', regionNoun: 'lowland', level: 0, basinM: 200 },
		{
			id: 'marsh',
			label: 'Marsh',
			regionNoun: 'marsh',
			level: 0,
			basinM: 230,
			holdsWater: true,
		},
	],
	cover: [
		{ id: 'forest', label: 'Forest', regionNoun: 'forest', maxHeightM: 1_500 },
		{ id: 'woodland', label: 'Woodland', regionNoun: 'woodland', maxHeightM: 1_200 },
		{ id: 'farmland', label: 'Farmland', regionNoun: 'farmland', maxHeightM: 900, of: 'fields' },
		{ id: 'dunes', label: 'Dunes', regionNoun: 'dunes', maxHeightM: 1_800, of: 'sand' },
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
		label: 'Route',
		noun: 'route',
		plural: 'routes',
		classes: [
			{ id: 'road', label: 'Road', noun: 'road', profile: 'road', changesTo: 'trail' },
			{ id: 'trail', label: 'Trail', noun: 'trail', profile: 'trail', changesTo: 'road' },
			{ id: 'railroad', label: 'Railroad', noun: 'railroad', profile: 'railroad' },
			{ id: 'sea-lane', label: 'Sea lane', noun: 'sea lane', profile: 'sea-lane' },
		],
	},
	details: {
		common: [{ id: 'aka', label: 'Also known as', type: 'text' }],
		byType: {
			settlement: [
				{ id: 'population', label: 'Population', type: 'number' },
				{ id: 'ruler', label: 'Leadership', type: 'text' },
				{ id: 'founded', label: 'Founded', type: 'text' },
				{
					id: 'partOf',
					label: 'Part of',
					type: 'entity',
					targets: ['settlement', 'polity'],
					inverse: 'Constituents',
				},
			],
			polity: [
				{
					id: 'capital',
					label: 'Capital',
					type: 'entity',
					targets: ['settlement'],
					inverse: 'Capital of',
				},
				{ id: 'ruler', label: 'Leadership', type: 'text' },
				{ id: 'government', label: 'Government', type: 'text' },
				{ id: 'demonym', label: 'Demonym', type: 'text' },
			],
		},
	},
	starter: {
		range: 'mountains',
		hills: 'hills',
		forest: 'forest',
		grove: 'woodland',
		basin: 'lowland',
	},
};
