// The app's own styles: axe judges contrast as the dialog is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import ReasonAction from './reason-action.svelte';

const PROPS = {
	label: 'Take down',
	title: 'Take down “Holt”',
	says: 'The world becomes private.',
	action: '?/takeDown',
	fields: { world: 'w1' },
	destructive: true,
};

async function opened() {
	await render(ReasonAction, { target: frame(560), props: PROPS });
	(page.getByRole('button', { name: 'Take down' }).element() as HTMLElement).focus();
	await userEvent.keyboard('{Enter}');
	const dialog = page.getByRole('dialog', { name: 'Take down “Holt”' });
	await expect.element(dialog).toBeVisible();
	await Promise.all(document.getAnimations().map((animation) => animation.finished));
	return dialog;
}

describe('an admin action that asks why first', () => {
	it('opens from its button to what it does and the reason, and posts both to its action', async () => {
		const dialog = await opened();
		await expect.element(dialog.getByText('The world becomes private.')).toBeVisible();
		await expect.element(dialog.getByLabelText('Reason')).toHaveFocus();
		await expect.element(dialog.getByLabelText('Reason')).toBeRequired();
		const form = dialog.element().querySelector('form');
		expect(form?.getAttribute('action')).toBe('?/takeDown');
		expect(form?.getAttribute('method')).toBe('POST');
		expect(new FormData(form as HTMLFormElement).get('world')).toBe('w1');
	});

	it('closes on Escape, back to its button', async () => {
		const dialog = await opened();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Take down' })).toHaveFocus();
	});

	it.each(['light', DARK_CLASS])('passes axe open in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await opened();
		// The dialog is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
