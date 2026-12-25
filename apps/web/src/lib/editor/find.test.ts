import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { answers, findNames, folded, MOST_FOUND, otherNameFound } from './find';

const names = (...all: string[]) => all.map((name, k) => ({ id: `e_${k}`, name }));
const found = (typed: string, among: { id: string; name: string }[]) =>
	findNames(typed, among).map(({ name }) => name);

describe('finding a name by typing part of it', () => {
	it('finds names holding what is typed, whatever their case and accents', () => {
		const among = names('Ashbury', 'Ålesund', 'Holt', 'Caldmoor');
		expect(found('ash', among)).toEqual(['Ashbury']);
		expect(found('ALE', among)).toEqual(['Ålesund']);
		expect(found('ålé', among)).toEqual(['Ålesund']);
		expect(found('moor', among)).toEqual(['Caldmoor']);
		expect(found('x', among)).toEqual([]);
	});

	it('lists the whole name first, then names it begins, then a later word, then the rest', () => {
		const among = names('Old Holt', 'Holtby', 'Sholt', 'Holt');
		expect(found('holt', among)).toEqual(['Holt', 'Holtby', 'Old Holt', 'Sholt']);
	});

	it('takes a word after any mark that is no letter or number', () => {
		expect(found('wood', names('Elder-wood', 'Driftwood'))).toEqual(['Elder-wood', 'Driftwood']);
	});

	it('lists names alike in how well they answer by name, then by id', () => {
		const among = [
			{ id: 'b', name: 'Holt' },
			{ id: 'a', name: 'holt' },
			{ id: 'c', name: 'Holt' },
		];
		expect(findNames('hol', among).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
	});

	it('finds a thing by its other name, after every thing found by its own', () => {
		const otherName = { label: 'Also known as', name: 'The Grey City' };
		const port = { id: 'port', name: 'Port Fairwind', otherName };
		const wood = { id: 'wood', name: 'Old Greywood' };
		const names = (typed: string) => findNames(typed, [port, wood]).map(({ name }) => name);
		expect(names('grey')).toEqual(['Old Greywood', 'Port Fairwind']);
		expect(names('the grey city')).toEqual(['Port Fairwind']);
		expect(answers('grey', port.name, 'capital', otherName)).toBe(true);
		expect(answers('grey', port.name, 'capital')).toBe(false);
	});

	it('says the other name only where nothing else explains why a thing is listed', () => {
		const otherName = { label: 'Also known as', name: 'The Grey Port' };
		const port = { name: 'Port Fairwind', otherName };
		expect(otherNameFound('grey', port)).toBe('Also known as The Grey Port');
		expect(otherNameFound('port', port)).toBeUndefined();
		expect(otherNameFound('wood', port)).toBeUndefined();
		expect(otherNameFound(' ', port)).toBeUndefined();
	});

	it('lists nothing for nothing typed, and no more than it shows', () => {
		const among = names(...Array.from({ length: MOST_FOUND * 2 }, (_, k) => `Holt ${k}`));
		expect(findNames('  ', among)).toEqual([]);
		expect(findNames('holt', among)).toHaveLength(MOST_FOUND);
	});

	it('finds every name by any part of it, and only names that hold it', () => {
		fc.assert(
			fc.property(
				fc.array(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 20 }),
				fc.nat(),
				fc.nat(),
				(all, pick, from) => {
					const among = names(...all);
					const target = among[pick % Math.max(1, among.length)];
					if (!target) return;
					const start = from % target.name.length;
					const part = target.name.slice(start, start + 3);
					const listed = findNames(part, among, among.length);
					if (part.trim().length > 0) expect(listed).toContain(target);
					for (const each of listed) expect(folded(each.name)).toContain(folded(part.trim()));
				},
			),
		);
	});
});

describe('narrowing a list', () => {
	it('answers to any part of a name, and to a kind by the start of its words', () => {
		expect(answers('  ', 'Holt', 'town')).toBe(true);
		expect(answers('ale', 'Ålesund', 'town')).toBe(true);
		expect(answers('OL', 'Holt', 'town')).toBe(true);
		expect(answers('range', 'The Teeth', 'mountain range')).toBe(true);
		expect(answers('own', 'Holt', 'town')).toBe(false);
	});
});
