// The app's own styles: axe judges contrast as the dialog is drawn.
import '../../../routes/layout.css';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { frame } from '../landing/test-frame';
import GrantForm from './grant-form.svelte';

it('grants Supporter for some days, or with no end, from the keyboard alone', async () => {
	await render(GrantForm, { target: frame(480) });
	(page.getByRole('button', { name: 'Grant Supporter' }).element() as HTMLElement).focus();
	await userEvent.keyboard('{Enter}');
	const dialog = page.getByRole('dialog', { name: 'Grant Supporter to this account' });
	const days = dialog.getByLabelText('Days');
	await expect.element(days).toHaveFocus();
	await expect.element(days).not.toBeRequired();
	await userEvent.keyboard('30');
	await userEvent.tab();
	await expect.element(dialog.getByLabelText('Reason')).toHaveFocus();
	await userEvent.keyboard('A gift');
	const form = dialog.element().querySelector('form') as HTMLFormElement;
	expect(form.getAttribute('action')).toBe('?/grant');
	expect(Object.fromEntries(new FormData(form))).toEqual({ days: '30', reason: 'A gift' });
});
