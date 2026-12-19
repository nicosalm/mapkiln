// The app's own styles: axe judges the dialog as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import AccountData from './account-data.svelte';

async function shown(props: { exporting?: boolean; deleting?: boolean } = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const onexport = vi.fn();
	const ondelete = vi.fn();
	await render(PagePart, {
		target,
		props: {
			component: AccountData,
			props: { exporting: false, deleting: false, onexport, ondelete, ...props },
		},
	});
	return { onexport, ondelete };
}

const settled = () => Promise.all(document.getAnimations().map((animation) => animation.finished));
const dialog = () => page.getByRole('alertdialog', { name: 'Delete your account?' });
const openDialog = () => page.getByRole('button', { name: 'Delete account' });

describe('an account’s data', () => {
	it('exports everything from its row, and says so while it does', async () => {
		const { onexport } = await shown();
		await page.getByRole('button', { name: 'Export', exact: true }).click();
		expect(onexport).toHaveBeenCalledOnce();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('holds the export while one is under way', async () => {
		await shown({ exporting: true });
		await expect.element(page.getByRole('button', { name: 'Exporting...' })).toBeDisabled();
	});

	it('asks before deleting, from the keyboard, and Escape puts everything back', async () => {
		const { ondelete } = await shown();
		openDialog().element().focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(dialog()).toBeVisible();
		await settled();
		for (const dark of [false, true]) {
			document.documentElement.classList.toggle('dark', dark);
			await settled();
			expect((await axe.run(document.body)).violations).toEqual([]);
		}
		document.documentElement.classList.remove('dark');
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => dialog().elements()).toEqual([]);
		expect(document.activeElement).toBe(openDialog().element());
		expect(ondelete).not.toHaveBeenCalled();
	});

	it('offers the export beside deleting, and deletes only when told to there', async () => {
		const { onexport, ondelete } = await shown();
		await openDialog().click();
		await dialog().getByRole('button', { name: 'Export first' }).click();
		expect(onexport).toHaveBeenCalledOnce();
		expect(ondelete).not.toHaveBeenCalled();
		await dialog().getByRole('button', { name: 'Delete account' }).click();
		expect(ondelete).toHaveBeenCalledOnce();
	});
});
