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
} as const;

export type ShortcutAction = keyof typeof SHORTCUTS;

/** Number keys pick a painting tool's options, in the order the options bar shows them. */
export const AREA_OPTION_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const MAC_PLATFORM = /Mac|iPhone|iPad/;

function isMac(): boolean {
	return typeof navigator !== 'undefined' && MAC_PLATFORM.test(navigator.platform);
}

const KEY_LABELS: Record<string, { mac: string; other: string }> = {
	$mod: { mac: '⌘', other: 'Ctrl' },
	Shift: { mac: '⇧', other: 'Shift' },
	Alt: { mac: '⌥', other: 'Alt' },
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
