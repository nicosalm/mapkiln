// The app's own styles: axe judges contrast as the lists are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { FlaggedWorld, TakenDownWorld } from '../../server/admin/flags';
import { DARK_CLASS, frame } from '../landing/test-frame';
import FlaggedWorlds from './flagged-worlds.svelte';
import TakenDownWorlds from './taken-down-worlds.svelte';

const OWNER = '00000000-0000-4000-8000-000000000001';
const FLAGGED: FlaggedWorld[] = [
	{
		id: '00000000-0000-4000-8000-0000000000a1',
		name: 'Holt',
		visibility: 'listed',
		takenDown: false,
		ownerId: OWNER,
		ownerName: 'Ada Lane',
		flagCount: 3,
		flags: [
			{
				id: crypto.randomUUID(),
				kind: 'offensive',
				note: 'Slurs in the place names.',
				notice: null,
				createdAt: '2026-12-03T10:00:00Z',
			},
			{
				id: crypto.randomUUID(),
				kind: 'spam',
				note: null,
				notice: null,
				createdAt: '2026-12-02T10:00:00Z',
			},
		],
	},
];
const TAKEN_DOWN: TakenDownWorld[] = [
	{
		id: '00000000-0000-4000-8000-0000000000a2',
		name: 'Fen',
		ownerId: OWNER,
		ownerName: null,
		reason: 'Hateful names',
		takenAt: '2026-12-03T12:00:00Z',
		kind: 'policy',
		strikes: null,
		counteredAt: null,
		counter: null,
		counterSentAt: null,
	},
];
const NOTICE_ID = '00000000-0000-4000-8000-0000000000c1';
/** A world with a copyright notice waiting, and one taken down for copyright whose owner has answered. */
const NOTICED: FlaggedWorld[] = [
	{
		id: '00000000-0000-4000-8000-0000000000a3',
		name: 'Carrow',
		visibility: 'link',
		takenDown: false,
		ownerId: OWNER,
		ownerName: 'Ada Lane',
		flagCount: 1,
		flags: [
			{
				id: NOTICE_ID,
				kind: 'copyright',
				note: null,
				notice: {
					work: 'The Atlas of Holt, 2019.',
					infringing: 'Its coast copies plate 4.',
					name: 'Rae Marsh',
					email: 'rae@example.com',
					phone: '555 0100',
					signature: 'Rae Marsh',
				},
				createdAt: '2026-12-04T10:00:00Z',
			},
		],
	},
];
const COUNTERED: TakenDownWorld[] = [
	{
		id: '00000000-0000-4000-8000-0000000000a4',
		name: 'Wick',
		ownerId: OWNER,
		ownerName: 'Ada Lane',
		reason: 'A notice says its coast copies the Atlas of Holt.',
		takenAt: '2026-12-04T12:00:00Z',
		kind: 'copyright',
		strikes: 2,
		// A Wednesday: ten business days on is the 23rd, fourteen the 29th.
		counteredAt: '2026-12-09T17:30:00Z',
		counter: {
			name: 'Ada Lane',
			address: '1 Mill Lane, Holt',
			phone: '555 0199',
			signature: 'Ada Lane',
		},
		counterSentAt: null,
	},
];

describe('the flags in the admin area', () => {
	it('lists each flagged world with its flags and its owner, and the worlds taken down with why', async () => {
		const target = frame(760);
		await render(FlaggedWorlds, { target, props: { worlds: FLAGGED } });
		await render(TakenDownWorlds, { target, props: { worlds: TAKEN_DOWN } });
		const flags = page.getByRole('list', { name: 'Flags on Holt' }).getByRole('listitem');
		await expect.element(flags.nth(0).getByText('Inappropriate content')).toBeVisible();
		await expect.element(flags.nth(0).getByText('Slurs in the place names.')).toBeVisible();
		await expect.element(flags.nth(1).getByText('Spam')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Ada Lane' }))
			.toHaveAttribute('href', `/admin/accounts/${OWNER}`);
		await expect.element(page.getByText('Reason: Hateful names')).toBeVisible();
		await expect.element(page.getByText('One older flag is not shown.')).toBeVisible();
	});

	it('takes a world down from the keyboard, the reason asked first', async () => {
		await render(FlaggedWorlds, { target: frame(760), props: { worlds: FLAGGED } });
		(
			page.getByRole('button', { name: 'Take down for the terms' }).element() as HTMLElement
		).focus();
		await userEvent.keyboard('{Enter}');
		const dialog = page.getByRole('dialog', { name: 'Take down “Holt” for breaking the terms' });
		await expect.element(dialog.getByLabelText('Reason')).toHaveFocus();
		await expect.element(dialog.getByLabelText('Reason')).toBeRequired();
		await expect.element(dialog.getByText(/its owner is emailed the reason/)).toBeVisible();
	});

	it('shows a copyright notice whole, and takes the world down for copyright as a strike', async () => {
		await render(FlaggedWorlds, { target: frame(760), props: { worlds: NOTICED } });
		const notice = page.getByRole('list', { name: 'Flags on Carrow' }).getByRole('listitem');
		await expect.element(notice.getByText('Copyright notice')).toBeVisible();
		await expect.element(notice.getByText('Rae Marsh', { exact: true }).first()).toBeVisible();
		await expect.element(notice.getByText('rae@example.com')).toBeVisible();
		await expect.element(notice.getByText('555 0100')).toBeVisible();
		await expect.element(notice.getByText('Claimant’s email')).toBeVisible();
		await expect.element(notice.getByText('The Atlas of Holt, 2019.')).toBeVisible();
		await expect.element(notice.getByText('Its coast copies plate 4.')).toBeVisible();
		await notice.getByRole('button', { name: 'Take down for copyright' }).click();
		const dialog = page.getByRole('dialog', { name: 'Take down “Carrow” for Rae Marsh’s notice' });
		await expect.element(dialog.getByText(/3 strikes close their account/)).toBeVisible();
		const form = dialog.element().querySelector('form');
		expect(form?.getAttribute('action')).toBe('?/takeDownForCopyright');
		expect(form?.querySelector<HTMLInputElement>('input[name="notice"]')?.value).toBe(NOTICE_ID);
	});

	// Regression: a takedown for copyright tied every notice waiting on the world, so whoever filed
	// one beside a real claim was sent the owner's counter-notice.
	it('takes a world down for copyright from each notice, naming that notice alone', async () => {
		const [world] = NOTICED;
		if (!world?.flags[0]) throw new Error('no notice');
		const other = {
			...world.flags[0],
			id: crypto.randomUUID(),
			notice: world.flags[0].notice && { ...world.flags[0].notice, name: 'Lee Fox' },
		};
		await render(FlaggedWorlds, {
			target: frame(760),
			props: { worlds: [{ ...world, flagCount: 2, flags: [world.flags[0], other] }] },
		});
		const notices = page.getByRole('list', { name: 'Flags on Carrow' }).getByRole('listitem');
		expect(page.getByRole('button', { name: 'Take down for copyright' }).elements()).toHaveLength(
			2,
		);
		await notices.nth(1).getByRole('button', { name: 'Take down for copyright' }).click();
		const dialog = page.getByRole('dialog', { name: 'Take down “Carrow” for Lee Fox’s notice' });
		await expect.element(dialog).toBeVisible();
		expect(dialog.element().querySelector<HTMLInputElement>('input[name="notice"]')?.value).toBe(
			other.id,
		);
	});

	it('offers a takedown for copyright only where a notice waits, and none of a world already taken down', async () => {
		const target = frame(760);
		await render(FlaggedWorlds, { target, props: { worlds: FLAGGED } });
		expect(page.getByRole('button', { name: 'Take down for copyright' }).elements()).toHaveLength(
			0,
		);
		await render(FlaggedWorlds, {
			target,
			props: { worlds: NOTICED.map((world) => ({ ...world, takenDown: true })) },
		});
		expect(page.getByRole('button', { name: 'Take down for copyright' }).elements()).toHaveLength(
			0,
		);
		await expect.element(page.getByRole('button', { name: 'Dismiss flags' }).nth(1)).toBeVisible();
	});

	it('shows an owner’s counter-notice with when to lift, to send on once', async () => {
		const target = frame(760);
		await render(TakenDownWorlds, { target, props: { worlds: COUNTERED } });
		await expect
			.element(page.getByText('For copyright: the owner has 2 of 3 strikes'))
			.toBeVisible();
		await expect.element(page.getByText('Ada Lane, 555 0199, 1 Mill Lane, Holt')).toBeVisible();
		await expect
			.element(page.getByText(/Not forwarded yet\. Lift between Dec 23, 2026 and\s+Dec 29, 2026/))
			.toBeVisible();
		await page.getByRole('button', { name: 'Forward counter-notice' }).click();
		const dialog = page.getByRole('dialog', { name: 'Forward the counter-notice for “Wick”' });
		expect(dialog.element().querySelector('form')?.getAttribute('action')).toBe('?/sendCounter');
		await userEvent.keyboard('{Escape}');
		await page.getByRole('button', { name: 'Lift takedown' }).click();
		await expect
			.element(page.getByRole('dialog').getByText(/no longer counts as a strike/))
			.toBeVisible();
		await userEvent.keyboard('{Escape}');
		target.replaceChildren();
		await render(TakenDownWorlds, {
			target,
			props: {
				worlds: COUNTERED.map((world) => ({ ...world, counterSentAt: '2026-12-10T09:00:00Z' })),
			},
		});
		await expect.element(page.getByText(/Forwarded Dec 10, 2026\./)).toBeVisible();
		expect(page.getByRole('button', { name: 'Forward counter-notice' }).elements()).toHaveLength(0);
	});

	it('says when nothing waits and nothing is taken down', async () => {
		const target = frame(760);
		await render(FlaggedWorlds, { target, props: { worlds: [] } });
		await render(TakenDownWorlds, { target, props: { worlds: [] } });
		await expect.element(page.getByText('No flags are waiting for review.')).toBeVisible();
		await expect.element(page.getByText('No worlds are taken down.')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		const target = frame(760);
		await render(FlaggedWorlds, { target, props: { worlds: [...FLAGGED, ...NOTICED] } });
		await render(TakenDownWorlds, { target, props: { worlds: [...TAKEN_DOWN, ...COUNTERED] } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
