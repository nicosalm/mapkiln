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

/**
 * The colors a flag is offered under the map style's realm colors, white and black: two rows of ten,
 * each color under its nearest relative in the row above. They are cloth's colors, and stand clear of
 * the realm colors and of each other.
 */
export const FLAG_PALETTE: readonly { name: string; hex: `#${string}` }[] = [
	{ name: 'Red', hex: '#ce2324' },
	{ name: 'Orange', hex: '#f27023' },
	{ name: 'Gold', hex: '#f4c423' },
	{ name: 'Green', hex: '#248a3f' },
	{ name: 'Royal blue', hex: '#1a4fb7' },
	{ name: 'Purple', hex: '#6b2fa5' },
	{ name: 'Magenta', hex: '#d93990' },
	{ name: 'Pink', hex: '#f7b5ca' },
	{ name: 'Cream', hex: '#fae6a5' },
	{ name: 'Gray', hex: '#8d939b' },
	{ name: 'Maroon', hex: '#67141b' },
	{ name: 'Brown', hex: '#70482b' },
	{ name: 'Olive', hex: '#6d7129' },
	{ name: 'Forest', hex: '#174825' },
	{ name: 'Navy', hex: '#142a5d' },
	{ name: 'Plum', hex: '#4b2260' },
	{ name: 'Mulberry', hex: '#80246c' },
	{ name: 'Coral', hex: '#f59693' },
	{ name: 'Mint', hex: '#9bdcb1' },
	{ name: 'Sky', hex: '#83c7f0' },
];
