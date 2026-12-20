import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { LANDING_LATITUDES, OPENING_LATITUDE } from './landing-editor';
import LatitudeChoice from './latitude-choice.svelte';
import { DARK_CLASS, frame } from './test-frame';

const latitude = (degrees: number) => page.getByRole('radio', { name: `${degrees}°` });

describe('the landing page’s latitudes', () => {
	it.each(['light', DARK_CLASS])(
		'offers each, with the one the world stands at chosen, and passes axe in the %s theme',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			render(LatitudeChoice, {
				target: frame(),
				props: { latitude: OPENING_LATITUDE, onchoose: () => {} },
			});
			await expect.element(page.getByRole('group', { name: 'Latitude' })).toBeVisible();
			for (const degrees of LANDING_LATITUDES)
				await expect.element(latitude(degrees)).toBeVisible();
			await expect.element(latitude(OPENING_LATITUDE)).toBeChecked();
			expect((await axe.run(document.body)).violations).toEqual([]);
		},
	);

	it('shows none chosen while the world stands between them', async () => {
		render(LatitudeChoice, { latitude: OPENING_LATITUDE + 1, onchoose: () => {} });
		for (const degrees of LANDING_LATITUDES)
			await expect.element(latitude(degrees)).not.toBeChecked();
	});

	it('moves the world to one by the pointer and by the keyboard, and to none by pressing the chosen one again', async () => {
		const onchoose = vi.fn();
		const [south = 0, , north = 0] = LANDING_LATITUDES;
		render(LatitudeChoice, { latitude: OPENING_LATITUDE, onchoose });
		await latitude(north).click();
		expect(onchoose).toHaveBeenLastCalledWith(north);
		onchoose.mockClear();
		await latitude(OPENING_LATITUDE).click();
		expect(onchoose).not.toHaveBeenCalled();
		(latitude(OPENING_LATITUDE).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowUp}{Enter}');
		expect(onchoose).toHaveBeenLastCalledWith(south);
	});
});
