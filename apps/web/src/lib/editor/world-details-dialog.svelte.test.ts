import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import WorldDetailsDialog from './world-details-dialog.svelte';

const rules = { rules: { region: { enabled: false } } };
const field = (name: string) => page.getByRole('textbox', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const dialog = () => page.getByRole('dialog', { name: 'World details' });

async function shown({
	at = 'name',
	cloud = true,
}: {
	at?: 'name' | 'subtitle';
	cloud?: boolean;
} = {}) {
	const calls = { onrename: vi.fn(), onsubtitle: vi.fn(), keep: vi.fn(async () => {}) };
	const descriptions = { read: async () => 'Islands in a cold sea.', keep: calls.keep };
	await render(PagePart, {
		props: {
			component: WorldDetailsDialog,
			props: {
				at,
				name: 'Hollin',
				subtitle: 'The Western Deep',
				...(cloud ? { descriptions } : {}),
				onrename: calls.onrename,
				onsubtitle: calls.onsubtitle,
			},
		},
	});
	await expect.element(dialog()).toBeVisible();
	return calls;
}

describe('the world’s details', () => {
	it('open with the name selected, so that it is typed over and kept with Enter', async () => {
		const { onrename, onsubtitle, keep } = await shown();
		await expect.element(field('Name')).toHaveFocus();
		await userEvent.keyboard('Cragholm{Enter}');
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Cragholm');
		expect(onsubtitle).not.toHaveBeenCalled();
		expect(keep).not.toHaveBeenCalled();
	});

	it('open at the subtitle from Style settings, say where each line is shown, and pass axe', async () => {
		const { onsubtitle } = await shown({ at: 'subtitle' });
		await expect.element(field('Subtitle')).toHaveFocus();
		await expect
			.element(field('Subtitle'))
			.toHaveAccessibleDescription(
				'Appears under the world’s name on the map, if turned on in Style settings.',
			);
		await expect.element(field('Description')).toHaveValue('Islands in a cold sea.');
		await expect
			.element(field('Description'))
			.toHaveAccessibleDescription('Introduces your world in the gallery.');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
		await field('Subtitle').fill('');
		await button('Save').click();
		expect(onsubtitle).toHaveBeenCalledExactlyOnceWith('');
	});

	it('ask for no description of a world that has none to set, nor for an empty name', async () => {
		const { onrename } = await shown({ cloud: false });
		await expect.element(field('Description')).not.toBeInTheDocument();
		await field('Name').fill('  ');
		await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');
		await userEvent.keyboard('{Enter}');
		expect(onrename).not.toHaveBeenCalled();
		await button('Cancel').click();
		await expect.element(dialog()).not.toBeInTheDocument();
	});

	it('stay open with what was typed where the description could not be saved, changing nothing else', async () => {
		const { onrename, keep } = await shown();
		keep.mockRejectedValueOnce(new Error('Offline'));
		await expect.element(field('Description')).toHaveValue('Islands in a cold sea.');
		await field('Name').fill('Cragholm');
		await field('Description').fill('A cold sea.');
		await button('Save').click();
		await expect.poll(() => keep.mock.calls.length).toBe(1);
		await expect.element(field('Description')).toHaveValue('A cold sea.');
		expect(onrename).not.toHaveBeenCalled();
		await button('Save').click();
		await expect.element(dialog()).not.toBeInTheDocument();
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Cragholm');
	});
});
