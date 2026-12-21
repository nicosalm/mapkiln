// The app's own styles: axe judges the dialog as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import UsernameDialog from './username-dialog.svelte';

async function shown(props: { error?: string; saves?: boolean } = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	const onsave = vi.fn(async () => props.saves ?? true);
	const onclose = vi.fn();
	const { unmount } = await render(PagePart, {
		target,
		props: {
			component: UsernameDialog,
			props: { open: true, username: 'ada', error: props.error, saving: false, onsave, onclose },
		},
	});
	onTestFinished(async () => {
		await unmount();
		target.remove();
		await expect.poll(() => dialog().elements()).toEqual([]);
	});
	await expect.element(dialog()).toBeVisible();
	await settled();
	// The pointer starts on the title: left where a test before pressed Change username, it opened
	// that button's tooltip, which then took the Escape meant for the dialog.
	await dialog().getByRole('heading', { name: 'Change username' }).hover();
	return { onsave, onclose };
}

const settled = () => Promise.all(document.getAnimations().map((animation) => animation.finished));
const dialog = () => page.getByRole('dialog', { name: 'Change username' });
const field = () => dialog().getByLabelText('Username');
const submit = () => dialog().getByRole('button', { name: 'Change username' });

describe('changing the username', () => {
	it('says what changing it does, opens on the username, and passes axe in both themes', async () => {
		await shown();
		await expect
			.element(dialog())
			.toHaveAccessibleDescription(
				'Your profile moves to a new address. Links to the old one stop working.',
			);
		await expect.element(field()).toHaveValue('ada');
		await expect.element(submit()).toHaveAttribute('aria-disabled', 'true');
		for (const dark of [false, true]) {
			document.documentElement.classList.toggle('dark', dark);
			await settled();
			expect((await axe.run(document.body)).violations).toEqual([]);
		}
		document.documentElement.classList.remove('dark');
	});

	it('takes a new username typed in lowercase and closes once it is changed', async () => {
		const { onsave } = await shown();
		await field().fill('Ada_Lane');
		await expect.element(field()).toHaveValue('ada_lane');
		await userEvent.keyboard('{Enter}');
		expect(onsave).toHaveBeenCalledWith('ada_lane');
		await expect.poll(() => dialog().elements()).toEqual([]);
	});

	it('stays open where the change is refused, with the reason beside the field', async () => {
		const { onsave } = await shown({
			error: 'That username is taken. Choose another.',
			saves: false,
		});
		await expect.element(field()).toHaveAttribute('aria-invalid', 'true');
		expect(dialog().getByRole('alert').element().textContent).toBe(
			'That username is taken. Choose another.',
		);
		await field().fill('ada_lane');
		await submit().click();
		expect(onsave).toHaveBeenCalledOnce();
		await expect.element(dialog()).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => dialog().elements()).toEqual([]);
	});

	it('closes from the keyboard without changing anything, and forgets its error', async () => {
		const { onsave, onclose } = await shown();
		await field().fill('ada_lane');
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => dialog().elements()).toEqual([]);
		expect(onsave).not.toHaveBeenCalled();
		expect(onclose).toHaveBeenCalledOnce();
	});
});
