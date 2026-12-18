// The app's own styles: axe judges contrast as the list is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { FOUNDER_PRODUCT } from '../../admin/forms';
import type { HeldEntitlement } from '../../server/admin/accounts';
import { DARK_CLASS, frame } from '../landing/test-frame';
import HeldEntitlements from './held-entitlements.svelte';

const NOW_MS = Date.UTC(2026, 11, 3);
const DAY_MS = 86_400_000;
const at = (days: number) => new Date(NOW_MS + days * DAY_MS).toISOString();

const row = (id: string, held: Partial<HeldEntitlement>): HeldEntitlement => ({
	id,
	source: 'grant',
	product: null,
	tier: 'regular',
	grants: null,
	reason: 'A tester',
	grantedBy: '6b2f8b1b-88b9-4680-8885-6d15582ff4ee',
	startsAt: at(-10),
	endsAt: null,
	...held,
});

const HELD = [
	row('00000000-0000-4000-8000-000000000001', {
		tier: 'ultimate',
		product: FOUNDER_PRODUCT,
		source: 'purchase',
		reason: null,
	}),
	row('00000000-0000-4000-8000-000000000002', { endsAt: at(20) }),
	row('00000000-0000-4000-8000-000000000003', { endsAt: at(-1), reason: 'Ended early' }),
	row('00000000-0000-4000-8000-000000000004', { startsAt: at(5), reason: 'Not yet' }),
];

describe('what an account holds', () => {
	it('says of each row what it is, where it came from and how long it runs', async () => {
		await render(HeldEntitlements, {
			target: frame(720),
			props: { entitlements: HELD, nowMs: NOW_MS },
		});
		const rows = page.getByRole('list', { name: 'Entitlements' }).getByRole('listitem');
		const said = (index: number) => rows.nth(index).element().textContent ?? '';
		await expect.poll(() => said(0)).toMatch(/Founder lifetime.*Purchased.*with no end date/s);
		expect(said(1)).toMatch(/Regular.*Granted.*2026 to Dec/s);
		expect(said(2)).toMatch(/Ended.*2026 to Dec/s);
	});

	it('ends from here only a grant still running', async () => {
		await render(HeldEntitlements, {
			target: frame(720),
			props: { entitlements: HELD, nowMs: NOW_MS },
		});
		const ends = page.getByRole('button', { name: 'End grant' });
		await expect.poll(() => ends.elements().length).toBe(1);
		const rows = page.getByRole('list', { name: 'Entitlements' }).getByRole('listitem');
		await expect.element(rows.nth(1).getByRole('button', { name: 'End grant' })).toBeVisible();
	});

	it('says when it holds nothing', async () => {
		await render(HeldEntitlements, {
			target: frame(720),
			props: { entitlements: [], nowMs: NOW_MS },
		});
		await expect.element(page.getByText('No grants, codes or purchases.')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(HeldEntitlements, {
			target: frame(720),
			props: { entitlements: HELD, nowMs: NOW_MS, message: 'That grant has ended already.' },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
