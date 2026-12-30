// One registry for keyboard shortcuts, so the key handler and every tooltip agree.

export const SHORTCUTS = {
	/** Saving is continuous: the key says where the world is kept, in place of the browser's Save page. */
	save: '$mod+s',
	undo: '$mod+z',
	redo: '$mod+Shift+z',
	zoomIn: '$mod+=',
	zoomOut: '$mod+-',
	fit: '$mod+0',
	brushSmaller: '[',
	brushLarger: ']',
	grid: "$mod+'",
	/** The browser's own search finds nothing on the map, whose names are drawn. */
	find: '$mod+f',
	/** The list of these keys (PLAN D98): the question mark, which is typed with Shift. */
	keys: 'Shift+?',
	/**
	 * The controls of the bar over what is selected, a name's (PLAN D85) or a peak's: Shift, so
	 * no tool's key is taken. The same key does the same to either.
	 */
	rename: 'F2',
	nameHidden: 'Shift+h',
	barSmaller: 'Shift+BracketLeft',
	barLarger: 'Shift+BracketRight',
	barSize: 'Shift+s',
	barDefault: 'Shift+p',
	/** A named thing's Details (PLAN D139): of what the pointer is on, else of what is selected. */
	details: 'i',
	/** To the Details of the thing the outline lists before or after the one shown. */
	detailsPrevious: 'ArrowLeft',
	detailsNext: 'ArrowRight',
	peakShape: 'Shift+v',
	/** Changes what is selected to another type: a road into a trail at once, a piece from a menu of them. */
	barType: 'Shift+d',
	/** Steps through Round out's issues while it is open (PLAN D150). Browsers use these keys for Find Next and Find Previous. */
	roundOutNext: '$mod+g',
	roundOutPrevious: '$mod+Shift+g',
} as const;

export type ShortcutAction = keyof typeof SHORTCUTS;

/**
 * The keys that zoom without a modifier, as on other maps. A plus is typed with Shift on some
 * keyboards, and the key it shares with the equals sign works without it.
 */
export const PLAIN_ZOOM_KEYS = { in: ['+', 'Shift++', '='], out: ['-'] } as const;

/** Opens Find as well: the key that menus of commands and names open with in other apps. */
export const FIND_TOO = '$mod+k';

/** Number keys pick a painting tool's options, in the order the options bar shows them. */
export const AREA_OPTION_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const MAC_PLATFORM = /Mac|iPhone|iPad/;

export function isMac(): boolean {
	return typeof navigator !== 'undefined' && MAC_PLATFORM.test(navigator.platform);
}

/**
 * A key an Apple keyboard has a sign and a word of its own for: the sign stands for it in a
 * shortcut, the word where a sentence names it.
 */
interface KeyLabel {
	mac: string;
	macName: string;
	other: string;
}

const KEY_LABELS: Record<string, KeyLabel> = {
	$mod: { mac: '⌘', macName: 'Command', other: 'Ctrl' },
	Shift: { mac: '⇧', macName: 'Shift', other: 'Shift' },
	Alt: { mac: '⌥', macName: 'Option', other: 'Alt' },
};

/** A key a binding names by where it lies, a digit's: "Digit1", which Shift leaves "1". */
const DIGIT_KEY = /^Digit(\d)$/;

/** Keys a binding names by where they lie, for Shift changes what they type: as their caps read. */
const PLACED_KEYS: Record<string, string> = {
	BracketLeft: '[',
	BracketRight: ']',
	ArrowLeft: '←',
	ArrowRight: '→',
};

/** A key of a binding as its cap reads, but for the modifiers. */
function capOf(part: string): string {
	const placed = PLACED_KEYS[part] ?? DIGIT_KEY.exec(part)?.[1];
	if (placed !== undefined) return placed;
	return part.length === 1 ? part.toUpperCase() : part;
}

/** Human-readable keys for a tinykeys binding, e.g. "$mod+Shift+z" → ["⌘", "⇧", "Z"]. */
export function shortcutKeys(binding: string): string[] {
	const mac = isMac();
	return binding.split('+').map((part) => {
		const label = KEY_LABELS[part];
		return label ? (mac ? label.mac : label.other) : capOf(part);
	});
}

/** A binding as `aria-keyshortcuts` says it: "Shift+Digit1" → "Shift+1", "$mod+z" → "Meta+Z". */
export function ariaShortcut(binding: string): string {
	const mac = isMac();
	return binding
		.split('+')
		.map((part) => {
			if (part === '$mod') return mac ? 'Meta' : 'Control';
			// An arrow is named here, not drawn.
			if (part.startsWith('Arrow')) return part;
			return capOf(part);
		})
		.join('+');
}

/**
 * What a key cue shows for a binding: its key, when one key alone is the whole shortcut. A
 * binding with modifiers has none: it does not fit in a button's corner.
 */
export function keyCue(binding: string): string | undefined {
	const keys = shortcutKeys(binding);
	return keys.length === 1 ? keys[0] : undefined;
}

/**
 * A binding with Shift as a cue beside a name shows it: the arrow every keyboard prints on
 * that key, then the key, "⇧1". A binding with any other modifier has none: its tooltip names it.
 */
export function chordCue(binding: string): string | undefined {
	const parts = binding.split('+');
	const key = parts.at(-1);
	const modifiers = parts.slice(0, -1);
	if (!key || modifiers.some((part) => part !== 'Shift')) return undefined;
	return `${modifiers.length > 0 ? SHIFT_ARROW : ''}${capOf(key)}`;
}

/** What a Shift key carries printed on it, on every keyboard. */
const SHIFT_ARROW = '⇧';

/** What a key is called where a sentence names it: "Option" on an Apple keyboard, "Alt" on any other. */
export function keyName(key: string): string {
	const label = KEY_LABELS[key];
	// A letter's cap is printed in capitals, as the tools' are.
	if (!label) return key.length === 1 ? key.toUpperCase() : key;
	return isMac() ? label.macName : label.other;
}

const KEY_CAP = /\{key:([^}]+)\}/g;

/**
 * Names a key in a sentence, by what a binding calls it ("Alt", "Shift", "Space"). Where the
 * sentence is shown (`keyedParts`) the key is a cap, called what the keyboard in use calls it.
 */
export function keyCap(key: string): string {
	return `{key:${key}}`;
}

/** A sentence in parts: its words, and the keys it names. */
export type KeyedPart = { text: string } | { key: string };

export function keyedParts(words: string): KeyedPart[] {
	const parts: KeyedPart[] = [];
	let from = 0;
	for (const named of words.matchAll(KEY_CAP)) {
		const [whole, key = ''] = named;
		if (named.index > from) parts.push({ text: words.slice(from, named.index) });
		parts.push({ key });
		from = named.index + whole.length;
	}
	if (from < words.length) parts.push({ text: words.slice(from) });
	return parts;
}
