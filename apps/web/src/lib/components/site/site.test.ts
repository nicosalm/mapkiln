import { describe, expect, it } from 'vitest';
import { appPageHasFooter } from './site';

describe('appPageHasFooter', () => {
	it('ends Your worlds and every page of the admin area in the footer, and nothing else of the app', () => {
		for (const path of ['/worlds', '/admin', '/admin/flags', '/admin/accounts/a1']) {
			expect(appPageHasFooter(path), path).toBe(true);
		}
		for (const path of ['/account', '/w/a1', '/administer', '/worlds/trash']) {
			expect(appPageHasFooter(path), path).toBe(false);
		}
	});
});
