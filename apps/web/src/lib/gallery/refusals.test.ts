import { describe, expect, it } from 'vitest';
import { FLAGS_PER_DAY, LISTING_ACCOUNT_DAYS } from '../account/limits';
import { CloudError } from '../worlds/cloud';
import { GALLERY_REFUSALS, galleryRefusal, listingOpensAt, listingTime } from './refusals';

const AT_LIMIT = '54000';

describe('the gallery’s refusals', () => {
	it('say which rule refused, naming its limit', () => {
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'listingAge'))).toBe(
			GALLERY_REFUSALS.listingAge,
		);
		expect(GALLERY_REFUSALS.listingAge).toContain(`${LISTING_ACCOUNT_DAYS} days`);
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'votingAge'))).toBe(
			'Your account must be at least a day old to vote.',
		);
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'flags'))).toContain(
			`${FLAGS_PER_DAY} reports a day`,
		);
	});

	it('say when a new account can first list a world', () => {
		const signedUp = '2026-12-23T20:13:00Z';
		const opensAt = Date.parse('2026-12-26T20:13:00Z');
		expect(listingOpensAt(signedUp, Date.parse(signedUp))).toBe(opensAt);
		expect(listingOpensAt(signedUp, opensAt - 1)).toBe(opensAt);
		expect(listingOpensAt(signedUp, opensAt)).toBeUndefined();
		expect(listingOpensAt(undefined, opensAt)).toBeUndefined();
	});

	it('say when listing opens as part of a sentence', () => {
		const opensAt = new Date(2026, 11, 26, 20, 46).getTime();
		expect(listingTime(opensAt, new Date(2026, 11, 23, 9).getTime())).toBe(
			'on December 26 at 8:46 PM',
		);
		expect(listingTime(opensAt, new Date(2026, 11, 26, 9).getTime())).toBe('today at 8:46 PM');
	});

	it('leave every other refusal to whoever shows it', () => {
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'maxEditors'))).toBeUndefined();
		expect(galleryRefusal(new CloudError('x', '42501', 'listingAge'))).toBeUndefined();
		expect(galleryRefusal(new Error('x'))).toBeUndefined();
	});
});
