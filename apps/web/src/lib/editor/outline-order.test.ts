import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { byTitle, isOutlineOrder, KeptSort, type Listed, listedByDistance } from './outline-order';

const listed = (key: string, title: string, at?: { x: number; y: number }): Listed => ({
	key,
	title,
	at,
});
const keys = (rows: Listed[]) => rows.map(({ key }) => key);

describe('the outline in one list', () => {
	it('lists by name whatever the case, two of one name by key', () => {
		const rows = [listed('b', 'holt'), listed('c', 'Ashford'), listed('a', 'Holt')];
		expect(keys(rows.toSorted(byTitle))).toEqual(['c', 'a', 'b']);
	});

	it('lists nearest the center first, two as far by name, and what lies nowhere last', () => {
		const rows = [
			listed('far', 'Far', { x: 900, y: 0 }),
			listed('gone', 'Gone'),
			listed('west', 'West', { x: -100, y: 0 }),
			listed('east', 'East', { x: 100, y: 0 }),
			listed('near', 'Near', { x: 10, y: 10 }),
		];
		expect(keys(listedByDistance(rows, { x: 0, y: 0 }))).toEqual([
			'near',
			'east',
			'west',
			'far',
			'gone',
		]);
		expect(keys(listedByDistance(rows, { x: 900, y: 0 }))[0]).toBe('far');
	});

	it('reads back only the orders it lists by', () => {
		expect(isOutlineOrder('distance')).toBe(true);
		expect(isOutlineOrder('size')).toBe(false);
	});
});

describe('a list sorted again', () => {
	const sorter = (compare = byTitle) => new KeptSort<Listed>(({ key }) => key, compare);

	it('comes out as a fresh sort does, whatever was sorted before', () => {
		const rows = fc.uniqueArray(
			fc.record({
				key: fc.integer({ min: 0, max: 40 }).map(String),
				title: fc.constantFrom('Holt', 'holt', 'Wick', 'Ashford', 'Élan', 'Elan'),
			}),
			{ selector: ({ key }) => key, maxLength: 30 },
		);
		fc.assert(
			fc.property(fc.array(rows, { minLength: 1, maxLength: 6 }), (lists) => {
				const kept = sorter();
				for (const list of lists) {
					const items = list.map(({ key, title }) => listed(key, title));
					expect(kept.sort(items)).toEqual(items.toSorted(byTitle));
				}
			}),
		);
	});

	it('compares each row only with its neighbor while the list is still in order', () => {
		let compared = 0;
		const kept = sorter((a, b) => {
			compared += 1;
			return byTitle(a, b);
		});
		const COUNT = 1_000;
		// In an order far from the one they sort into, as rows read from a world are.
		const rows = Array.from({ length: COUNT }, (_, k) =>
			listed(`${k}`, `Town ${(k * 577) % COUNT}`),
		);
		kept.sort(rows);
		compared = 0;
		kept.sort(rows.map((row) => ({ ...row })));
		expect(compared).toBeLessThan(COUNT);
	});
});
