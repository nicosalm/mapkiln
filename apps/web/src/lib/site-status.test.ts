import { expect, it } from 'vitest';
import { servedStatus, USUAL_STATUS } from './site-status';

// Regression: the admin area is drawn on the server, where there is no page to read yet, and
// every page of it failed.
it('is taken as usual where a page is drawn on the server', () => {
	expect(typeof document).toBe('undefined');
	expect(servedStatus()).toEqual(USUAL_STATUS);
});
