import { describe, expect, it } from 'vitest';
import { AREA_OPTION_KEYS, keyCue, SHORTCUTS } from './shortcuts';
import { TOOLS } from './tools';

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
