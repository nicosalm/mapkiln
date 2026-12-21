import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import KarmaFigure from './karma-figure.svelte';

const GROUNDS = ['bg-surface', 'bg-surface-sunken', 'bg-overlay', 'bg-overlay-hover'] as const;

describe('a karma figure', () => {
	it.each([false, true])(
		'reads on every ground, at its coolest and its hottest, dark %s',
		async (dark) => {
			document.documentElement.classList.toggle(DARK_CLASS, dark);
			const target = frame();
			for (const ground of GROUNDS) {
				const box = target.appendChild(document.createElement('div'));
				box.className = `${ground} p-4 text-xs`;
				const letters = box.appendChild(document.createElement('span'));
				letters.className = 'text-karma';
				letters.textContent = '1,250 karma';
			}
			expect(page.getByText('1,250 karma').elements()).toHaveLength(GROUNDS.length);
			const found = await axe.run(target, { runOnly: ['color-contrast'] });
			expect(found.violations).toEqual([]);
			expect(found.incomplete).toEqual([]);
		},
	);

	it('glows once there is any, in its letters alone, and is plain at none', async () => {
		const target = frame();
		await render(KarmaFigure, { target, props: { value: 0, unit: true } });
		await render(KarmaFigure, { target, props: { value: 7, unit: true } });
		const drawn = (text: string) => getComputedStyle(page.getByText(text).element());
		expect(drawn('0 karma').animationName).toBe('none');
		expect(drawn('7 karma').animationName).toBe('karma-glow');
		expect(drawn('7 karma').textShadow).toBe('none');
	});
});
