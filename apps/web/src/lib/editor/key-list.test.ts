import { DEFAULT_CONTENT_PACK } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { keyGroups } from './key-list';
import { FIND_TOO, PLAIN_ZOOM_KEYS, SHORTCUTS } from './shortcuts';
import { STAGES } from './stages';
import { TOOLS } from './tools';

const bindingsOf = (editing: boolean) =>
	keyGroups(DEFAULT_CONTENT_PACK, editing).flatMap((group) =>
		group.entries.flatMap((entry) => (entry.binding ? [entry.binding] : [])),
	);

describe('the list of the editor’s keys', () => {
	it('names every key the key handler binds: each tool’s, each stage’s and each shortcut’s', () => {
		const listed = new Set(bindingsOf(true));
		for (const { entries } of keyGroups(DEFAULT_CONTENT_PACK))
			for (const { also } of entries) if (also) listed.add(also);
		const handled = [
			...TOOLS.map((tool) => tool.shortcut),
			...STAGES.map((stage) => stage.shortcut),
			...Object.values(SHORTCUTS),
			FIND_TOO,
		];
		expect(handled.filter((binding) => !listed.has(binding))).toEqual([]);
	});

	it('names the plain keys that zoom, whether or not the world can be edited', () => {
		for (const editing of [true, false]) {
			const view = keyGroups(DEFAULT_CONTENT_PACK, editing).find(({ id }) => id === 'view');
			const plain = view?.entries.flatMap((entry) => (entry.plain ? [entry.plain] : []));
			expect(plain).toEqual([PLAIN_ZOOM_KEYS.in[0], PLAIN_ZOOM_KEYS.out[0]]);
		}
	});

	it('says what each key does once in a group, and names a key for each', () => {
		for (const editing of [true, false]) {
			for (const group of keyGroups(DEFAULT_CONTENT_PACK, editing)) {
				const labels = group.entries.map((entry) => entry.label);
				expect(new Set(labels).size).toBe(labels.length);
				for (const entry of group.entries) expect(entry.binding ?? entry.keys).toBeTruthy();
			}
		}
	});

	// Regression: a selected road's bend answered the arrows and Delete, and the list named neither.
	it('names the keys a selected road’s bend answers to, where the world may be changed', () => {
		const bend = (editing: boolean) =>
			keyGroups(DEFAULT_CONTENT_PACK, editing).find((group) => group.id === 'bend');
		expect(bend(true)?.entries.map((entry) => entry.label)).toEqual([
			'Move it',
			'Move in larger steps',
			'Remove it',
		]);
		expect(bend(false)).toBeUndefined();
	});

	it('leaves out what changes the world where it is only viewed', () => {
		const groups = keyGroups(DEFAULT_CONTENT_PACK, false);
		expect(groups.map((group) => group.id)).toEqual(['tools', 'view', 'map']);
		const [tools] = groups;
		expect(tools?.entries.map((entry) => entry.label)).toEqual(['Select', 'Pan', 'Measure']);
		const listed = new Set(bindingsOf(false));
		for (const action of ['undo', 'redo', 'brushSmaller', 'nameHidden'] as const) {
			expect(listed.has(SHORTCUTS[action])).toBe(false);
		}
	});
});
