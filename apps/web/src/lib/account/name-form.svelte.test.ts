import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { frame } from '../components/landing/test-frame';
import NameForm from './name-form.svelte';

const field = () => page.getByLabelText('Display name');

async function shown(save: (name: string) => Promise<string | undefined>) {
	const onsaved = vi.fn();
	await render(NameForm, {
		target: frame(360),
		props: { action: 'Join', busyLabel: 'Joining', takesFocus: true, onsaved, save },
	});
	return onsaved;
}

describe('name form', () => {
	it('takes the keyboard, saves the name with Enter and passes axe', async () => {
		const save = vi.fn(async () => undefined);
		const onsaved = await shown(save);
		await expect.element(field()).toHaveFocus();
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await userEvent.keyboard('Bo Reyes{Enter}');
		expect(save).toHaveBeenCalledWith('Bo Reyes');
		await vi.waitFor(() => expect(onsaved).toHaveBeenCalledOnce());
	});

	it('does not save a name of spaces', async () => {
		const save = vi.fn(async () => undefined);
		await shown(save);
		await userEvent.keyboard('   {Enter}');
		expect(save).not.toHaveBeenCalled();
	});

	it('shows why a name was refused, and does not go on', async () => {
		const onsaved = await shown(async () => 'Names cannot use that word.');
		await userEvent.keyboard('Staff{Enter}');
		await expect.element(page.getByRole('alert')).toHaveTextContent('Names cannot use that word.');
		expect(onsaved).not.toHaveBeenCalled();
	});
});
