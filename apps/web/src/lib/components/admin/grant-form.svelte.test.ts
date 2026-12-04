// The app's own styles: axe judges contrast as the form is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import GrantForm from './grant-form.svelte';

describe('the grant form', () => {
	it('asks for days except of the founder lifetime, which has no end date', async () => {
		await render(GrantForm, { target: frame(480) });
		const days = page.getByLabelText('Days');
		await expect.element(days).toBeEnabled();
		await page.getByLabelText('Founder lifetime').click();
		await expect.element(days).toBeDisabled();
		await expect.element(page.getByText('The founder lifetime has no end date.')).toBeVisible();
	});

	it('is filled in from the keyboard alone', async () => {
		await render(GrantForm, { target: frame(480) });
		await userEvent.tab();
		await expect.element(page.getByLabelText('Regular')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByLabelText('Ultimate')).toBeChecked();
		await userEvent.tab();
		await expect.element(page.getByLabelText('Days')).toHaveFocus();
		await userEvent.tab();
		await expect.element(page.getByLabelText('Reason')).toHaveFocus();
		await userEvent.tab();
		await expect.element(page.getByRole('button', { name: 'Grant' })).toHaveFocus();
	});

	it('says why it was refused', async () => {
		await render(GrantForm, { target: frame(480), props: { message: 'Enter a reason.' } });
		await expect.element(page.getByRole('alert')).toHaveTextContent('Enter a reason.');
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(GrantForm, { target: frame(480), props: { message: 'Enter a reason.' } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
