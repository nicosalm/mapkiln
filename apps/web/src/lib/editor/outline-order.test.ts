import { describe, expect, it } from 'vitest';
import {
	isOutlineOrder,
	KeptRows,
	type Listed,
	listedByDistance,
	listedByName,
} from './outline-order';

const listed = (key: string, title: string, at?: { x: number; y: number }): Listed => ({
	key,
	title,
	at,
});
const keys = (rows: Listed[]) => rows.map(({ key }) => key);

describe('the outline in one list', () => {
	it('lists by name whatever the case, two of one name by key', () => {
		const rows = [listed('b', 'holt'), listed('c', 'Ashford'), listed('a', 'Holt')];
		expect(keys(listedByName(rows))).toEqual(['c', 'a', 'b']);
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

describe('rows kept between lists', () => {
	const row = (key: string, title: string) => ({ key, title });
	const keeper = () => new KeptRows<ReturnType<typeof row>>((was, now) => was.title === now.title);

	it('gives the very row last given where it reads the same, wherever it now stands', () => {
		const rows = keeper();
		const [first] = rows.keep([{ id: 'towns', rows: [row('a', 'Holt'), row('b', 'Wick')] }]);
		const [again] = rows.keep([{ id: 'towns', rows: [row('b', 'Wick'), row('a', 'Holtby')] }]);
		expect(again?.id).toBe('towns');
		expect(again?.rows[0]).toBe(first?.rows[1]);
		expect(again?.rows[1]).toEqual(row('a', 'Holtby'));
	});

	it('lets go of a row no list holds any more', () => {
		const rows = keeper();
		const [first] = rows.keep([{ rows: [row('a', 'Holt')] }]);
		rows.keep([{ rows: [] }]);
		const [again] = rows.keep([{ rows: [row('a', 'Holt')] }]);
		expect(again?.rows[0]).not.toBe(first?.rows[0]);
	});
});
