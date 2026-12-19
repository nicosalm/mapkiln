import { describe, expect, it } from 'vitest';
import { CloudError, INVITE_FOR_ANOTHER_EMAIL } from './cloud';
import { INVITE_NO_LONGER_WORKS, joinRefusal } from './join';

const AT_LIMIT = '54000';

describe('joinRefusal', () => {
	it('names the answers that end an invite for whoever holds it', () => {
		expect(joinRefusal(new CloudError('gone', INVITE_NO_LONGER_WORKS))).toBe('expired');
		expect(joinRefusal(new CloudError('full', AT_LIMIT, 'maxEditors'))).toBe('full');
		expect(joinRefusal(new CloudError('elsewhere', INVITE_FOR_ANOTHER_EMAIL))).toBe('other-email');
	});

	// Regression: a join that failed for any reason said the link no longer worked, and forgot it.
	it('takes anything else for a failure the link may be tried again after', () => {
		expect(joinRefusal(new TypeError('Failed to fetch'))).toBeUndefined();
		expect(joinRefusal(new CloudError('connection lost', '08006'))).toBeUndefined();
	});
});
