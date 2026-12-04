import { describe, expect, it } from 'vitest';
import { CODE_FORM } from '../../admin/forms';
import { parseBatch } from './codes';

function form(fields: Partial<Record<keyof typeof CODE_FORM, string>>): FormData {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields))
		data.set(CODE_FORM[name as keyof typeof CODE_FORM], value);
	return data;
}

const ORDER = {
	batch: 'Testers',
	prefix: 'beta',
	tier: 'regular',
	days: '30',
	expires: '2027-01-31',
	count: '20',
};

describe('a batch of codes asked for', () => {
	it('reads what the form says, nothing for days or expiry meaning for good and never', () => {
		expect(parseBatch(form(ORDER))).toEqual({
			batch: 'Testers',
			prefix: 'beta',
			tier: 'regular',
			days: 30,
			expires: '2027-01-31',
			count: 20,
		});
		expect(parseBatch(form({ ...ORDER, prefix: '', days: '', expires: '' }))).toEqual({
			batch: 'Testers',
			prefix: undefined,
			tier: 'regular',
			days: undefined,
			expires: undefined,
			count: 20,
		});
	});

	it('refuses a batch with no name, a prefix of more than letters and digits, a tier not sold or too many codes', () => {
		for (const wrong of [
			{ batch: ' ' },
			{ prefix: 'be-ta' },
			{ tier: 'founder' },
			{ count: '0' },
			{ count: '1001' },
			{ days: '-3' },
			{ expires: 'soon' },
		]) {
			expect(parseBatch(form({ ...ORDER, ...wrong }))).toBeUndefined();
		}
	});
});
