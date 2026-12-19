// The app's own styles: axe judges contrast as the count is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from './landing/test-frame';
import LengthCount from './length-count.svelte';

const MAX = 50;
const count = () => document.querySelector<HTMLElement>('#count');

describe('a field’s count', () => {
	it('is only read out while the value is far from its limit', async () => {
		await render(LengthCount, {
			target: frame(320),
			props: { id: 'count', value: 'Ada', max: MAX },
		});
		expect(count()?.className).toContain('sr-only');
		expect(count()?.textContent?.trim()).toBe(`3/${MAX} characters`);
	});

	it.each(['light', DARK_CLASS])(
		'shows near the limit, and in the danger color at it, in the %s theme',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			const near = await render(LengthCount, {
				target: frame(320),
				props: { id: 'count', value: 'a'.repeat(45), max: MAX },
			});
			expect(count()?.className).not.toContain('sr-only');
			expect(count()?.className).toContain('text-fg-muted');
			await near.rerender({ value: 'a'.repeat(MAX) });
			await expect.element(page.getByText(`${MAX}/${MAX} characters`)).toBeVisible();
			expect(count()?.className).toContain('text-danger-text');
			expect((await axe.run(document.body)).violations).toEqual([]);
		},
	);
});
