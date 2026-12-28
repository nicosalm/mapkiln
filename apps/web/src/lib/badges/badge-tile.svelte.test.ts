import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../testing/keyboard';
import PagePart from '../testing/page-part.svelte';
import BadgeTile from './badge-tile.svelte';
import { BADGE_KINDS, BADGE_LEVELS, BADGES, badgeOf, FOUNDER_BADGE } from './badges';

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

async function shown(badge = badgeOf('karma', 2, 397)): Promise<HTMLElement> {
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
	it('is named with its level, its progress and what earns it, to the pointer and to the keyboard', async () => {
		const target = await shown();
		const badge = page.getByRole('img', {
			name: 'Ember (Level 2), 397 of 500 karma: Votes on all listed worlds',
		});
		await expect.element(badge).toBeVisible();
		expect(badge.element().textContent).toMatch(/397\/500\s+karma/);
		await keyboardBefore(target);
		await userEvent.tab();
		await expect.element(badge).toHaveFocus();
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent)
			.toContain('Level 2 of 4 Votes on all listed worlds');
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	// Regression: beside a badge at a phone's edge, the tooltip ran off the screen.
	it('opens its tooltip whole on a phone', async () => {
		await page.viewport(PHONE.width, PHONE.height);
		onTestFinished(() => page.viewport(LAPTOP.width, LAPTOP.height));
		const target = await shown(badgeOf('coeditors', 1, 2));
		target.style.marginInlineStart = `${PHONE.width / 2}px`;
		await page.getByRole('img', { name: /^Pair/ }).hover();
		const tooltip = () => document.querySelector('[data-slot="tooltip-content"]');
		await expect.poll(() => tooltip()?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
		await expect.poll(() => tooltip()?.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
		expect(tooltip()?.getBoundingClientRect().right).toBeLessThanOrEqual(PHONE.width);
	});

	it('gives the count alone at the highest level', async () => {
		await shown(badgeOf('coeditors', 4, 1200));
		const badge = page.getByRole('img', { name: /^Guild \(Level 4\), 1,200 co-editors:/ });
		await expect.element(badge).toBeVisible();
		expect(badge.element().textContent).toMatch(/Guild\s*1,200\s+co-editors/);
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
				const badge = badgeOf(kind, level, BADGES[kind].levels[level].threshold);
				expect(badge.picture, `${kind} ${level}`).toMatch(/\.png|^data:image\/png/);
				expect(badge.name.length).toBeGreaterThan(0);
			}
	});
});
