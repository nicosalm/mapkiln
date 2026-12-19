import { describe, expect, it } from 'vitest';
import { FLAGS_PER_DAY, LISTING_ACCOUNT_DAYS } from '../account/limits';
import { CloudError } from '../worlds/cloud';
import { GALLERY_REFUSALS, galleryRefusal } from './refusals';

const AT_LIMIT = '54000';

describe('the gallery’s refusals', () => {
	it('say which rule refused, naming its limit', () => {
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'listingAge'))).toBe(
			GALLERY_REFUSALS.listingAge,
		);
		expect(GALLERY_REFUSALS.listingAge).toContain(`${LISTING_ACCOUNT_DAYS} days`);
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'votingAge'))).toBe(
			'An account can vote a day after it signs up.',
		);
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'flags'))).toContain(
			`${FLAGS_PER_DAY} reports a day`,
		);
	});

	it('leave every other refusal to whoever shows it', () => {
		expect(galleryRefusal(new CloudError('x', AT_LIMIT, 'maxEditors'))).toBeUndefined();
		expect(galleryRefusal(new CloudError('x', '42501', 'listingAge'))).toBeUndefined();
		expect(galleryRefusal(new Error('x'))).toBeUndefined();
	});
});
