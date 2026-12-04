// The app's own styles: axe judges contrast as the dialog is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import FlagDialog from './flag-dialog.svelte';

async function shown(props: Record<string, unknown>) {
	await render(PagePart, {
		target: frame(),
		props: { component: FlagDialog, props: { worldName: 'Holt', flag: vi.fn(), ...props } },
	});
}

const settled = () => Promise.all(document.getAnimations().map((animation) => animation.finished));

describe('flagging a world from the gallery', () => {
	it('asks for a reason, by keyboard, and sends it with the note', async () => {
		const flag = vi.fn(async () => {});
		await shown({ flag });
		(page.getByRole('button', { name: 'Flag' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		const dialog = page.getByRole('dialog', { name: 'Flag “Holt”' });
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByRole('button', { name: 'Flag', exact: true })).toBeDisabled();
		await dialog.getByRole('radio', { name: 'Offensive' }).click();
		await dialog.getByLabelText('Details').fill('Slurs in the place names.');
		await dialog.getByRole('button', { name: 'Flag', exact: true }).click();
		expect(flag).toHaveBeenCalledWith('offensive', 'Slurs in the place names.');
		await expect.element(dialog).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'You flagged this world' }))
			.toHaveAttribute('aria-disabled', 'true');
	});

	it('opens no second time once flagged', async () => {
		await shown({ flagged: 'spam' });
		(page.getByRole('button', { name: 'You flagged this world' }).element() as HTMLElement).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({});
		await page.getByRole('button', { name: 'Flag' }).click();
		await settled();
		// The dialog is portaled to the body, outside the test's landmarks, as it is outside the page's.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
