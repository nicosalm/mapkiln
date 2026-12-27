import type { OthersChange, StepSummary, UndoStep } from '@map/doc';
import { DEFAULT_CONTENT_PACK } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { HISTORY_START, historyRows, othersRows, stepWords } from './history-words';

const step = (
	id: number,
	parent: number | undefined,
	children: number[] = [],
	summary?: StepSummary,
): UndoStep => ({
	id,
	parent,
	children,
	summary,
	at: undefined,
	others: [],
});
const said = (summary: StepSummary) => stepWords(step(1, 0, [], summary), DEFAULT_CONTENT_PACK);

describe('what the history calls a step', () => {
	it('calls the state before any change Opened, and a step it is told nothing of Edited', () => {
		expect(stepWords(step(0, undefined))).toBe(HISTORY_START);
		expect(stepWords(step(1, 0))).toBe('Edited');
	});

	it('says what was painted, in the pack’s own words, and what was cleared or taken back', () => {
		const [relief] = DEFAULT_CONTENT_PACK.relief;
		expect(
			said({ what: 'paint', how: 'added', which: 'surface', value: { surface: 'land' } }),
		).toBe('Painted land');
		expect(
			said({ what: 'paint', how: 'added', which: 'surface', value: { surface: 'water' } }),
		).toBe('Painted water');
		expect(said({ what: 'paint', how: 'added' })).toBe('Painted terrain');
		expect(
			said({ what: 'paint', how: 'added', which: 'relief', value: { relief: relief?.id } }),
		).toBe(`Painted ${relief?.label.toLowerCase()}`);
		expect(said({ what: 'paint', how: 'added', which: 'cover', value: null })).toBe(
			'Erased some cover',
		);
		// Regression: land taken from a realm was listed as a realm painted.
		expect(
			said({ what: 'paint', how: 'added', which: 'political', value: { entity: 'e_west' } }),
		).toBe('Painted a realm');
		expect(said({ what: 'paint', how: 'added', which: 'political', value: null })).toBe(
			'Erased part of a realm',
		);
		expect(said({ what: 'paint', how: 'removed', which: 'surface' })).toBe('Removed a stroke');
	});

	it('says what the world’s look was set to, as Style settings names it', () => {
		expect(
			said({ what: 'meta', how: 'changed', which: 'defaultStyle', value: 'builtin:parchment' }),
		).toBe('Map style: Parchment');
		expect(said({ what: 'meta', how: 'changed', which: 'typeface', value: 'hand' })).toBe(
			'Typeface: Hand-lettered',
		);
		expect(said({ what: 'meta', how: 'changed', which: 'units', value: 'mi' })).toBe(
			'Units: Miles',
		);
		expect(said({ what: 'meta', how: 'changed', which: 'subtitle', value: 'The West' })).toBe(
			'Subtitle: The West',
		);
		expect(said({ what: 'meta', how: 'changed', which: 'description', value: [] })).toBe(
			'Edited world description',
		);
		expect(said({ what: 'meta', how: 'changed', which: 'subtitle', value: undefined })).toBe(
			'Removed subtitle',
		);
		// The decorations are listed in the order the panel lists them, whatever order they are kept in.
		expect(
			said({ what: 'meta', how: 'changed', which: 'sheet', value: { parts: ['frame', 'title'] } }),
		).toBe('Decorations: Title, Frame');
		expect(said({ what: 'meta', how: 'changed', which: 'sheet', value: { parts: [] } })).toBe(
			'Decorations: None',
		);
	});

	it('says which decoration a step showed or hid, where the steps before it say what was shown', () => {
		const sheet = (id: number, parent: number, children: number[], parts: string[]) =>
			step(id, parent, children, {
				what: 'meta',
				how: 'changed',
				which: 'sheet',
				value: { parts },
			});
		const rows = historyRows(
			[
				step(0, undefined, [1]),
				sheet(1, 0, [2], ['title']),
				sheet(2, 1, [4, 3], ['title', 'frame']),
				sheet(4, 2, [], ['frame']),
				sheet(3, 2, [], ['north', 'scale']),
			],
			3,
		);
		expect(rows.map((row) => stepWords(row.step, DEFAULT_CONTENT_PACK, row.shownBefore))).toEqual([
			'Opened',
			// What the world opened with is not known: the first says what it left shown.
			'Decorations: Title',
			'Showed frame',
			'Hid title',
			// More than one changed at once, as a version restored does: the whole is said.
			'Decorations: Compass, Scale bar',
		]);
	});

	it('names what was named, added, edited or removed', () => {
		expect(said({ what: 'entity', how: 'added', name: 'Aldmark' })).toBe('Named Aldmark');
		expect(said({ what: 'entity', how: 'changed', name: 'Aldmark' })).toBe('Edited Aldmark');
		expect(said({ what: 'entity', how: 'removed' })).toBe('Removed a name');
		expect(said({ what: 'feature', how: 'added', which: 'settlement', name: 'Holt' })).toBe(
			'Added Holt',
		);
		expect(said({ what: 'feature', how: 'added', which: 'route', value: 'trail' })).toBe(
			'Drew a trail',
		);
		expect(said({ what: 'feature', how: 'removed', which: 'route', value: undefined })).toBe(
			'Removed a route',
		);
		expect(said({ what: 'setting', how: 'changed', which: 'no.such.setting', value: 1 })).toBe(
			'Changed world settings',
		);
	});
});

describe('how the history lays the steps out', () => {
	// 0 - 1 - 2 - 3, with a branch 4 - 5 left behind at 1, and a branch 6 left behind at 2.
	const STEPS = [
		step(0, undefined, [1]),
		step(1, 0, [4, 2]),
		step(4, 1, [5]),
		step(5, 4),
		step(2, 1, [6, 3]),
		step(6, 2),
		step(3, 2),
	];

	it('reads the steps down the page, a branch left behind under the step it left from and set in by a column', () => {
		const rows = historyRows(STEPS, 3);
		expect(rows.map(({ step: { id }, column }) => [id, column])).toEqual([
			[0, 0],
			[1, 0],
			[4, 1],
			[5, 1],
			[2, 0],
			[6, 1],
			[3, 0],
		]);
		expect(rows.filter(({ branches }) => branches).map(({ step: { id } }) => id)).toEqual([4, 6]);
		// The trunk runs on past the rows of a branch left behind.
		expect(rows.find(({ step: { id } }) => id === 5)?.through).toEqual([0]);
		expect(rows.find(({ step: { id } }) => id === 3)?.through).toEqual([]);
	});

	it('marks the steps on the way to where the world stands, wherever that is', () => {
		const onWay = (at: number) =>
			historyRows(STEPS, at)
				.filter((row) => row.onWay)
				.map(({ step: { id } }) => id);
		expect(onWay(3)).toEqual([0, 1, 2, 3]);
		expect(onWay(5)).toEqual([0, 1, 4, 5]);
		expect(onWay(1)).toEqual([0, 1]);
	});

	it('says whether a step is followed in its own column', () => {
		const continues = Object.fromEntries(
			historyRows(STEPS, 3).map((row) => [row.step.id, row.continues]),
		);
		expect(continues).toEqual({ 0: true, 1: true, 4: true, 5: false, 2: true, 6: false, 3: false });
	});
});

describe('what others changed', () => {
	const BOB = { id: 'bob', name: 'Bob' };
	const painted: StepSummary = {
		what: 'paint',
		how: 'added',
		which: 'surface',
		value: { surface: 'land' },
	};
	const change = (by: OthersChange['by'], summary: StepSummary, at: number): OthersChange => ({
		summary,
		by,
		at,
	});

	it('is said once where the same person did the same thing several times running, with how often and when last', () => {
		const rows = othersRows([
			change(BOB, painted, 1),
			change(BOB, painted, 2),
			change(undefined, painted, 3),
			change(BOB, { what: 'entity', how: 'added', name: 'Bobland' }, 4),
			change(BOB, painted, 5),
		]);
		expect(rows.map(({ by, words, times, at }) => [by?.name, words, times, at])).toEqual([
			['Bob', 'Painted land', 2, 2],
			[undefined, 'Painted land', 1, 3],
			['Bob', 'Named Bobland', 1, 4],
			['Bob', 'Painted land', 1, 5],
		]);
	});
});
