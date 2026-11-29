// One registry for keyboard shortcuts, so the key handler and every tooltip agree.

export const SHORTCUTS = {
	undo: '$mod+z',
	redo: '$mod+Shift+z',
	zoomIn: '$mod+=',
	zoomOut: '$mod+-',
	fit: '$mod+0',
	brushSmaller: '[',
	brushLarger: ']',
	grid: "$mod+'",
	find: '$mod+f',
} as const;

export type ShortcutAction = keyof typeof SHORTCUTS;

/** Number keys pick a painting tool's options, in the order the options bar shows them. */
export const AREA_OPTION_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const MAC_PLATFORM = /Mac|iPhone|iPad/;

function isMac(): boolean {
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

/** Human-readable keys for a tinykeys binding, e.g. "$mod+Shift+z" → ["⌘", "⇧", "Z"]. */
export function shortcutKeys(binding: string): string[] {
	const mac = isMac();
	return binding.split('+').map((part) => {
		const label = KEY_LABELS[part];
		if (label) return mac ? label.mac : label.other;
		return part.length === 1 ? part.toUpperCase() : part;
	});
}

/**
 * What a key cue shows for a binding: its key, when one key alone is the whole shortcut. A
 * binding with modifiers has none: it does not fit in a button's corner.
 */
export function keyCue(binding: string): string | undefined {
	const keys = shortcutKeys(binding);
	return keys.length === 1 ? keys[0] : undefined;
}

/** What a key is called where a sentence names it: "Option" on an Apple keyboard, "Alt" on any other. */
export function keyName(key: string): string {
	const label = KEY_LABELS[key];
	if (!label) return key;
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
