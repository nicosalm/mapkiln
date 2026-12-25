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
				createdAt: '2026-12-03T10:00:00Z',
			},
			{
				id: crypto.randomUUID(),
				kind: 'spam',
				note: null,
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
		(page.getByRole('button', { name: 'Take down' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		const dialog = page.getByRole('dialog', { name: 'Take down “Holt”' });
		await expect.element(dialog.getByLabelText('Reason')).toHaveFocus();
		await expect.element(dialog.getByLabelText('Reason')).toBeRequired();
		await expect.element(dialog.getByText(/its owner is emailed the reason/)).toBeVisible();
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
		await render(FlaggedWorlds, { target, props: { worlds: FLAGGED } });
		await render(TakenDownWorlds, { target, props: { worlds: TAKEN_DOWN } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
