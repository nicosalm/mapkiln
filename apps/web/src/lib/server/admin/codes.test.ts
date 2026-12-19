import { describe, expect, it } from 'vitest';
import { CODE_FORM } from '../../admin/forms';
import { deletedSays, parseBatch } from './codes';

function form(fields: Partial<Record<keyof typeof CODE_FORM, string>>): FormData {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields))
		data.set(CODE_FORM[name as keyof typeof CODE_FORM], value);
	return data;
}

const ORDER = {
	batch: 'Testers',
	prefix: 'beta',
	days: '30',
	expires: '2027-01-31',
	count: '20',
	uses: '1',
};

describe('a batch of codes asked for', () => {
	it('reads what the form says, nothing for days or expiry meaning for good and never', () => {
		expect(parseBatch(form(ORDER))).toEqual({
			batch: 'Testers',
			prefix: 'beta',
			days: 30,
			expires: '2027-01-31',
			count: 20,
			uses: 1,
		});
		expect(parseBatch(form({ ...ORDER, prefix: '', days: '', expires: '' }))).toEqual({
			batch: 'Testers',
			prefix: undefined,
			days: undefined,
			expires: undefined,
			count: 20,
			uses: 1,
		});
	});

	it('reads a code made for many accounts', () => {
		expect(parseBatch(form({ ...ORDER, count: '1', uses: '500' }))).toMatchObject({
			count: 1,
			uses: 500,
		});
	});

	it('refuses a batch with no name, a prefix of more than letters and digits, too many codes or uses', () => {
		for (const wrong of [
			{ uses: '' },
			{ uses: '0' },
			{ uses: '100001' },
			{ batch: ' ' },
			{ prefix: 'be-ta' },
			{ count: '0' },
			{ count: '1001' },
			{ days: '-3' },
			{ expires: 'soon' },
		]) {
			expect(parseBatch(form({ ...ORDER, ...wrong }))).toBeUndefined();
		}
	});
});

describe('a batch deleted', () => {
	it('says what went and what can no longer be redeemed', () => {
		expect(deletedSays({ deleted: 10, ended: 0 })).toBe('Deleted 10 codes.');
		expect(deletedSays({ deleted: 1, ended: 1 })).toBe(
			'Deleted 1 code. 1 code with uses left can no longer be redeemed.',
		);
		expect(deletedSays({ deleted: 0, ended: 2 })).toBe(
			'2 codes with uses left can no longer be redeemed.',
		);
		expect(deletedSays({ deleted: 0, ended: 0 })).toBe(
			'No code in this batch could still be redeemed.',
		);
	});
});
