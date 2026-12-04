// The app's own styles: axe judges contrast as the list is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { OwnedWorld } from '../../server/admin/accounts';
import { DARK_CLASS, frame } from '../landing/test-frame';
import OwnedWorlds from './owned-worlds.svelte';

const world = (
	name: string,
	deletedAt: string | null,
	takedownReason: string | null = null,
): OwnedWorld => ({
	id: crypto.randomUUID(),
	name,
	docBytes: 2_400_000,
	visibility: 'link',
	updatedAt: '2026-12-02T10:00:00Z',
	deletedAt,
	takedownReason,
	members: 3,
});
const WORLDS = [
	world('Holt', null),
	world('Gone', '2026-12-01T10:00:00Z'),
	world('Fen', null, 'Hateful names'),
];

describe('the worlds an account owns', () => {
	it('gives a world to another account, and restores one from the trash', async () => {
		await render(OwnedWorlds, { target: frame(760), props: { worlds: WORLDS } });
		const rows = page.getByRole('list', { name: 'Worlds it owns' }).getByRole('listitem');
		await expect.element(rows.nth(0).getByText('2.4 MB')).toBeVisible();
		await expect.element(rows.nth(0).getByText('3 members')).toBeVisible();
		await rows.nth(0).getByRole('button', { name: 'Give to another account' }).click();
		const dialog = page.getByRole('dialog', { name: 'Give “Holt” to another account' });
		await expect.element(dialog.getByLabelText('New owner')).toBeRequired();
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(rows.nth(1).getByRole('button', { name: 'Restore' })).toBeVisible();
		await expect.element(rows.nth(1).getByRole('button', { name: 'Open to read' })).toBeVisible();
		await expect
			.element(rows.nth(1).getByRole('button', { name: 'Give to another account' }))
			.not.toBeInTheDocument();
		await expect.element(rows.nth(2).getByText('Taken down')).toBeVisible();
	});

	it('opens a world’s transfer from the keyboard, at the new owner', async () => {
		await render(OwnedWorlds, { target: frame(760), props: { worlds: WORLDS } });
		(
			page.getByRole('button', { name: 'Give to another account' }).first().element() as HTMLElement
		).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByLabelText('New owner')).toHaveFocus();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(OwnedWorlds, {
			target: frame(760),
			props: { worlds: WORLDS, message: 'That world is not this account’s.' },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
