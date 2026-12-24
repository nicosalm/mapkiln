// The symbols a flag may bear, as the flag's builder lists them. Their pixels are apart, in `flag-symbol-pixels.ts`.

export interface FlagSymbol {
	id: string;
	label: string;
}

export interface FlagSymbolGroup {
	id: string;
	label: string;
	symbols: readonly FlagSymbol[];
}

export const FLAG_SYMBOL_GROUPS: readonly FlagSymbolGroup[] = [
	{
		id: 'beasts',
		label: 'Beasts',
		symbols: [
			{ id: 'lion', label: 'Lion' },
			{ id: 'leopard', label: 'Leopard' },
			{ id: 'bear', label: 'Bear' },
			{ id: 'wolf', label: 'Wolf' },
			{ id: 'fox', label: 'Fox' },
			{ id: 'hound', label: 'Hound' },
			{ id: 'boar', label: 'Boar' },
			{ id: 'boars-head', label: 'Boar’s head' },
			{ id: 'stag', label: 'Stag' },
			{ id: 'horse', label: 'Horse' },
			{ id: 'goat', label: 'Goat' },
			{ id: 'rams-head', label: 'Ram’s head' },
			{ id: 'bulls-head', label: 'Bull’s head' },
			{ id: 'elephant', label: 'Elephant' },
			{ id: 'squirrel', label: 'Squirrel' },
			{ id: 'tiger', label: 'Tiger' },
			{ id: 'cat', label: 'Cat' },
			{ id: 'bull', label: 'Bull' },
			{ id: 'ram', label: 'Ram' },
			{ id: 'antelope', label: 'Antelope' },
			{ id: 'giraffe', label: 'Giraffe' },
			{ id: 'monkey', label: 'Monkey' },
			{ id: 'rabbit', label: 'Rabbit' },
			{ id: 'hedgehog', label: 'Hedgehog' },
		],
	},
	{
		id: 'monsters',
		label: 'Monsters',
		symbols: [
			{ id: 'dragon', label: 'Dragon' },
			{ id: 'wyvern', label: 'Wyvern' },
			{ id: 'griffin', label: 'Griffin' },
			{ id: 'unicorn', label: 'Unicorn' },
			{ id: 'pegasus', label: 'Pegasus' },
			{ id: 'winged-lion', label: 'Winged lion' },
			{ id: 'sphinx', label: 'Sphinx' },
			{ id: 'cockatrice', label: 'Cockatrice' },
			{ id: 'serpent', label: 'Serpent' },
			{ id: 'phoenix', label: 'Phoenix' },
			{ id: 'manticore', label: 'Manticore' },
			{ id: 'enfield', label: 'Enfield' },
		],
	},
	{
		id: 'birds',
		label: 'Birds',
		symbols: [
			{ id: 'eagle', label: 'Eagle' },
			{ id: 'double-eagle', label: 'Double-headed eagle' },
			{ id: 'falcon', label: 'Falcon' },
			{ id: 'raven', label: 'Raven' },
			{ id: 'owl', label: 'Owl' },
			{ id: 'heron', label: 'Heron' },
			{ id: 'peacock', label: 'Peacock' },
			{ id: 'pelican', label: 'Pelican' },
			{ id: 'ostrich', label: 'Ostrich' },
			{ id: 'parrot', label: 'Parrot' },
		],
	},
	{
		id: 'nature',
		label: 'Nature',
		symbols: [
			{ id: 'oak', label: 'Oak' },
			{ id: 'acorn', label: 'Acorn' },
			{ id: 'rose', label: 'Rose' },
			{ id: 'thistle', label: 'Thistle' },
			{ id: 'trefoil', label: 'Trefoil' },
			{ id: 'wheat', label: 'Wheat' },
			{ id: 'laurel', label: 'Laurel' },
			{ id: 'sun', label: 'Sun' },
			{ id: 'crescent', label: 'Crescent' },
			{ id: 'star', label: 'Star' },
			{ id: 'dolphin', label: 'Dolphin' },
			{ id: 'escallop', label: 'Scallop' },
			{ id: 'cinquefoil', label: 'Cinquefoil' },
			{ id: 'pomegranate', label: 'Pomegranate' },
			{ id: 'ammonite', label: 'Ammonite' },
			{ id: 'whelk', label: 'Whelk' },
		],
	},
	{
		id: 'crosses',
		label: 'Crosses',
		symbols: [
			{ id: 'cross-pattee', label: 'Cross pattee' },
			{ id: 'cross-celtic', label: 'Celtic cross' },
			{ id: 'cross-fleury', label: 'Cross fleury' },
			{ id: 'cross-moline', label: 'Cross moline' },
			{ id: 'fleur-de-lis', label: 'Fleur-de-lis' },
		],
	},
	{
		id: 'objects',
		label: 'Objects',
		symbols: [
			{ id: 'crown', label: 'Crown' },
			{ id: 'tower', label: 'Tower' },
			{ id: 'rook', label: 'Rook' },
			{ id: 'ship', label: 'Ship' },
			{ id: 'anchor', label: 'Anchor' },
			{ id: 'sword', label: 'Sword' },
			{ id: 'axe', label: 'Axe' },
			{ id: 'arrowhead', label: 'Arrowhead' },
			{ id: 'hammer', label: 'Hammer' },
			{ id: 'key', label: 'Key' },
			{ id: 'bell', label: 'Bell' },
			{ id: 'horn', label: 'Horn' },
			{ id: 'wheel', label: 'Wheel' },
			{ id: 'hand', label: 'Hand' },
			{ id: 'heart', label: 'Heart' },
			{ id: 'compass', label: 'Compass' },
			{ id: 'skull', label: 'Skull' },
			{ id: 'scimitar', label: 'Scimitar' },
		],
	},
];
