import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AREA_OPTION_KEYS,
	ariaShortcut,
	chordCue,
	FIND_TOO,
	type KeyedPart,
	keyCap,
	keyCue,
	keyedParts,
	keyName,
	SHORTCUTS,
	shortcutKeys,
} from './shortcuts';
import { STAGES } from './stages';
import { TOOLS, toolById, toolHint } from './tools';

const APPLE = 'MacIntel';
const OTHERS = ['Win32', 'Linux x86_64'];
/** The keys a sentence could spell out instead of naming them as caps. */
const SPELLED_KEY = /\b(Alt|Option|Shift|Space|Ctrl|Control|Command|Enter|Escape|Esc)\b/;

function onKeyboard(platform: string): void {
	vi.stubGlobal('navigator', { platform });
}

describe('a key bound where it lies', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('reads as its cap: a digit Shift turns into a sign reads as the digit, a bracket as the bracket', () => {
		for (const platform of [APPLE, ...OTHERS]) {
			onKeyboard(platform);
			const shift = platform === APPLE ? '⇧' : 'Shift';
			expect(shortcutKeys('Shift+Digit1')).toEqual([shift, '1']);
			expect(shortcutKeys(SHORTCUTS.barSmaller)).toEqual([shift, '[']);
			expect(shortcutKeys(SHORTCUTS.barLarger)).toEqual([shift, ']']);
		}
	});

	it('is said to assistive technology as the keys it is pressed with', () => {
		onKeyboard(APPLE);
		expect(ariaShortcut('Shift+Digit1')).toBe('Shift+1');
		expect(ariaShortcut(SHORTCUTS.find)).toBe('Meta+F');
		onKeyboard('Win32');
		expect(ariaShortcut(SHORTCUTS.find)).toBe('Control+F');
		expect(ariaShortcut(SHORTCUTS.barLarger)).toBe('Shift+]');
	});

	it('shows Shift as its arrow beside a name, every stage’s key its own, and no other modifier', () => {
		expect(STAGES.map(({ shortcut }) => chordCue(shortcut))).toEqual(['⇧1', '⇧2', '⇧3']);
		expect(chordCue('b')).toBe('B');
		expect(chordCue(SHORTCUTS.find)).toBeUndefined();
		expect(chordCue(SHORTCUTS.redo)).toBeUndefined();
	});

	it('takes no key a tool, an option or another shortcut has', () => {
		const bindings = [
			...TOOLS.map((tool) => tool.shortcut),
			...AREA_OPTION_KEYS,
			...STAGES.map((stage) => stage.shortcut),
			...Object.values(SHORTCUTS),
			FIND_TOO,
		];
		expect(new Set(bindings.map((binding) => binding.toLowerCase())).size).toBe(bindings.length);
	});
});

describe('keyCue', () => {
	it('is the key itself where one key is the whole shortcut, letters in capitals', () => {
		expect(keyCue('b')).toBe('B');
		expect(keyCue('[')).toBe('[');
		expect(keyCue('3')).toBe('3');
	});

	it('is nothing for a shortcut with modifiers', () => {
		expect(keyCue(SHORTCUTS.undo)).toBeUndefined();
		expect(keyCue(SHORTCUTS.redo)).toBeUndefined();
		expect(keyCue(SHORTCUTS.grid)).toBeUndefined();
	});

	it('gives every tool and every option key a cue of its own', () => {
		const cues = [...TOOLS.map((tool) => tool.shortcut), ...AREA_OPTION_KEYS].map(keyCue);
		expect(cues.every((cue) => cue !== undefined)).toBe(true);
		expect(new Set(cues).size).toBe(cues.length);
	});
});

describe('keyName', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('calls a modifier what an Apple keyboard calls it, there', () => {
		onKeyboard(APPLE);
		expect(keyName('Alt')).toBe('Option');
		expect(keyName('$mod')).toBe('Command');
		expect(keyName('Shift')).toBe('Shift');
	});

	it.each(OTHERS)('calls a modifier what any other keyboard calls it, on %s', (platform) => {
		onKeyboard(platform);
		expect(keyName('Alt')).toBe('Alt');
		expect(keyName('$mod')).toBe('Ctrl');
		expect(keyName('Shift')).toBe('Shift');
	});

	it.each([APPLE, ...OTHERS])('calls any other key what a binding calls it, on %s', (platform) => {
		onKeyboard(platform);
		expect(keyName('Space')).toBe('Space');
		expect(keyName('Enter')).toBe('Enter');
	});

	it('leaves a shortcut its signs on an Apple keyboard: a name is for a sentence', () => {
		onKeyboard(APPLE);
		expect(shortcutKeys('$mod+Alt+Shift+z')).toEqual(['⌘', '⌥', '⇧', 'Z']);
		onKeyboard(OTHERS[0] ?? '');
		expect(shortcutKeys('$mod+Alt+Shift+z')).toEqual(['Ctrl', 'Alt', 'Shift', 'Z']);
	});
});

describe('keyedParts', () => {
	it('parts a sentence into its words and the keys it names, in order', () => {
		const sentence = `Hold ${keyCap('Alt')} to put it there, or ${keyCap('Shift')}.`;
		expect(keyedParts(sentence)).toEqual([
			{ text: 'Hold ' },
			{ key: 'Alt' },
			{ text: ' to put it there, or ' },
			{ key: 'Shift' },
			{ text: '.' },
		]);
	});

	it('gives a sentence that names no key whole, a key alone as itself, and nothing for nothing', () => {
		expect(keyedParts('Drag to move around.')).toEqual([{ text: 'Drag to move around.' }]);
		expect(keyedParts(keyCap('Space'))).toEqual([{ key: 'Space' }]);
		expect(keyedParts('')).toEqual([]);
	});

	it('leaves what a pack’s noun stands for in the words: only a key is a cap', () => {
		expect(keyedParts(`Put a {noun}: hold ${keyCap('Alt')}`)).toEqual([
			{ text: 'Put a {noun}: hold ' },
			{ key: 'Alt' },
		]);
	});

	it('gives back every word and every key of any sentence', () => {
		const words = fc.string({ minLength: 1 }).filter((text) => !/[{}]/.test(text));
		const key = fc.string({ minLength: 1 }).filter((name) => !name.includes('}'));
		const part: fc.Arbitrary<KeyedPart> = fc.oneof(fc.record({ text: words }), fc.record({ key }));
		fc.assert(
			fc.property(fc.array(part), (parts) => {
				const sentence = parts
					.map((each) => ('key' in each ? keyCap(each.key) : each.text))
					.join('');
				// Words that follow words are one run of words.
				const runs: KeyedPart[] = [];
				for (const each of parts) {
					const last = runs.at(-1);
					if ('text' in each && last && 'text' in last) last.text += each.text;
					else runs.push({ ...each });
				}
				expect(keyedParts(sentence)).toEqual(runs);
			}),
		);
	});
});

describe('the keys a tool’s hint names', () => {
	const named = (words: string) =>
		keyedParts(words).flatMap((part) => ('key' in part ? [part.key] : []));

	it('are the ones that work the tool: Alt to put a settlement exactly or leave a road’s end free, Space to move around, Shift for a straight line', () => {
		expect(named(toolById('point').hint)).toEqual(['Alt']);
		expect(named(toolById('route').hint)).toEqual(['Alt']);
		expect(named(toolById('pan').hint)).toEqual(['Space']);
		expect(named(toolById('measure').hint)).toEqual(['Shift']);
	});

	it('are all shown as caps: no hint spells a key out in its words', () => {
		for (const tool of TOOLS) {
			for (const { id: stage } of STAGES) {
				for (const part of keyedParts(toolHint(tool, stage))) {
					if ('text' in part) expect(part.text, tool.id).not.toMatch(SPELLED_KEY);
					else expect(part.key, tool.id).toMatch(/^\S+$/);
				}
			}
		}
	});
});
