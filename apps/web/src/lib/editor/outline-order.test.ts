import { describe, expect, it } from 'vitest';
import { isOutlineOrder, type Listed, listedByDistance, listedByName } from './outline-order';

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
