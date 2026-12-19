// The app's own styles: axe judges contrast as the button is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { notify } from '../notify';
import PagePart from '../testing/page-part.svelte';
import VoteButton from './vote-button.svelte';

const NAME = /^Vote for Holt,/;

async function shown(props: Record<string, unknown>) {
	await render(PagePart, {
		target: frame(),
		props: {
			component: VoteButton,
			props: { worldName: 'Holt', votes: 4, voted: false, member: false, vote: vi.fn(), ...props },
		},
	});
}

describe('the vote for a listed world', () => {
	it('is given and taken back by pointer and by keyboard, the votes counted at once', async () => {
		const vote = vi.fn(async (up: boolean) => (up ? 5 : 4));
		await shown({ vote });
		const button = page.getByRole('button', { name: NAME });
		await expect.element(button).toHaveAttribute('aria-pressed', 'false');
		await button.click();
		await expect.element(button).toHaveAttribute('aria-pressed', 'true');
		await expect.element(button).toHaveAccessibleName('Vote for Holt, 5 votes');
		expect(vote).toHaveBeenLastCalledWith(true);
		(button.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(button).toHaveAttribute('aria-pressed', 'false');
		await expect.element(button).toHaveAccessibleName('Vote for Holt, 4 votes');
		expect(vote).toHaveBeenLastCalledWith(false);
	});

	it('draws a vote given in the accent, and one not given as any other button', async () => {
		await shown({ voted: true, vote: vi.fn(async () => 3) });
		const accent = document.body.appendChild(document.createElement('span'));
		accent.className = 'text-primary';
		const given = page.getByRole('button', { name: NAME });
		expect(getComputedStyle(given.element()).color).toBe(getComputedStyle(accent).color);
		accent.remove();
		await given.click();
		await expect.element(given).toHaveAttribute('aria-pressed', 'false');
		expect(getComputedStyle(given.element()).color).not.toBe(getComputedStyle(accent).color);
	});

	it('goes back to how it was when the vote fails, and says so', async () => {
		const failed = vi.spyOn(notify, 'error');
		await shown({ vote: vi.fn(async () => Promise.reject(new Error('offline'))) });
		const button = page.getByRole('button', { name: NAME });
		await button.click();
		await vi.waitFor(() =>
			expect(failed).toHaveBeenCalledWith('Could not vote', expect.anything()),
		);
		await expect.element(button).toHaveAttribute('aria-pressed', 'false');
		await expect.element(button).toHaveAccessibleName('Vote for Holt, 4 votes');
	});

	it('leads someone signed out to sign in', async () => {
		await shown({ signInHref: '/sign-in?next=%2Fgallery' });
		await expect
			.element(page.getByRole('link', { name: NAME }))
			.toHaveAttribute('href', '/sign-in?next=%2Fgallery');
	});

	it('tells someone in the world why it takes no vote from them', async () => {
		const vote = vi.fn();
		await shown({ member: true, vote });
		const refused = page.getByRole('button', { name: NAME });
		await expect.element(refused).toHaveAttribute('aria-disabled', 'true');
		await refused.hover();
		await expect
			.element(page.getByText('You can’t vote for worlds you’re in').first())
			.toBeVisible();
		(refused.element() as HTMLElement).click();
		expect(vote).not.toHaveBeenCalled();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ voted: true });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
