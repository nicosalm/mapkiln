import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../testing/keyboard';
import PagePart from '../testing/page-part.svelte';
import BadgeTile from './badge-tile.svelte';
import { BADGE_KINDS, BADGE_LEVELS, badgeOf, FOUNDER_BADGE } from './badges';

async function shown(badge = badgeOf('karma', 2)): Promise<HTMLElement> {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: BadgeTile, props: { badge } },
	});
	return target;
}

describe('a badge', () => {
	it('is named with its level and how it is earned, to the pointer and to the keyboard', async () => {
		const target = await shown();
		const badge = page.getByRole('img', {
			name: 'Ember (Level 2): 100 karma from the votes on listed worlds',
		});
		await expect.element(badge).toBeVisible();
		await keyboardBefore(target);
		await userEvent.tab();
		await expect.element(badge).toHaveFocus();
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent)
			.toContain('Ember (Level 2) 100 karma from the votes on listed worlds');
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('names a badge of one level without a level', async () => {
		await shown(FOUNDER_BADGE);
		await expect
			.element(page.getByRole('img', { name: 'Founder: An early supporter of MapKiln' }))
			.toBeVisible();
	});

	it('has a picture for every kind at every level, each named', () => {
		for (const kind of BADGE_KINDS)
			for (const level of BADGE_LEVELS) {
				const badge = badgeOf(kind, level);
				expect(badge.picture, `${kind} ${level}`).toMatch(/\.png|^data:image\/png/);
				expect(badge.name.length).toBeGreaterThan(0);
			}
	});
});
