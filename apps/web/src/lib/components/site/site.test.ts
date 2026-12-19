import { describe, expect, it } from 'vitest';
import { appPageHasFooter } from './site';

describe('appPageHasFooter', () => {
	it('ends Your worlds, Account and every page of the admin area in the footer, and nothing else of the app', () => {
		for (const path of ['/worlds', '/account', '/admin', '/admin/flags', '/admin/accounts/a1']) {
			expect(appPageHasFooter(path), path).toBe(true);
		}
		for (const path of ['/w/a1', '/administer', '/worlds/trash', '/accounts']) {
			expect(appPageHasFooter(path), path).toBe(false);
		}
	});
});
