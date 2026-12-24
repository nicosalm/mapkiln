// The interface's form (PLAN D128): a tile on its foot, what is chosen held down in a well, a menu
// that opens at once, and every control in the interface's own face. Each is one class or token
// away from being lost, so each is looked at as it is drawn.
import '../../routes/layout.css';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import AccountMenu from '../components/account/account-menu.svelte';
import { frame } from '../components/landing/test-frame';
import PageTabs, { type PageTab } from '../components/site/page-tabs.svelte';
import { Toaster } from '../components/ui/sonner/index.js';
import WorldMissing from '../editor/world-missing.svelte';
import { notify } from '../notify';
import { keyboardBefore } from '../testing/keyboard';

const TABS: PageTab[] = [
	{ href: '/worlds', label: 'Worlds', current: false },
	{ href: '/worlds?view=trash', label: 'Trash', current: true },
];
/** A shadow that falls straight down and is not blurred: a foot. */
const FOOT = /\b0px 2px 0px 0px\b/;
const INSET = /\binset\b/;
/** The keyboard's ring: a shadow all round, neither moved nor blurred. */
const RING = /\b0px 0px 0px 3px\b/;
/** The same about the foot, which stands as far down as it is deep. */
const RING_ROUND_FOOT = /\b0px 2px 0px 3px\b/;
const shadowOf = (part: Element) => getComputedStyle(part).boxShadow;
const cssColor = (token: string) => {
	const probe = document.body.appendChild(document.createElement('span'));
	probe.style.color = `var(--${token})`;
	const { color } = getComputedStyle(probe);
	probe.remove();
	return color;
};
/** The two ways out of a page with no world: Sign in, the one accent, and a plain tile beside it. */
const noWorld = (target: HTMLElement) =>
	render(WorldMissing, {
		target,
		props: { byLink: false, session: 'guest', signInHref: '/sign-in' },
	});

describe('the interface’s form', () => {
	it('stands a button on its foot, and keeps the foot beside the keyboard’s ring', async () => {
		const target = frame();
		await noWorld(target);
		const [accent, plain] = [
			page.getByRole('link', { name: 'Sign in' }).element(),
			page.getByRole('link', { name: 'Go to your worlds' }).element(),
		];
		expect(shadowOf(accent)).toMatch(FOOT);
		expect(shadowOf(plain)).toMatch(FOOT);
		await keyboardBefore(target);
		await userEvent.tab();
		await expect.element(page.getByRole('link', { name: 'Sign in' })).toHaveFocus();
		// The ring comes over the time a control takes to answer, so it is waited for.
		await expect.poll(() => shadowOf(accent)).toMatch(RING);
		expect(shadowOf(accent)).toMatch(FOOT);
	});

	// Regression: a filled button had a clear border, where the foot showed as a dark frame and, in
	// Firefox, the page as a white line.
	it('runs a filled button’s color to its edge, with no border between it and its foot', async () => {
		await noWorld(frame());
		const accent = page.getByRole('link', { name: 'Sign in' }).element();
		expect(getComputedStyle(accent).borderWidth).toBe('0px');
		expect(shadowOf(accent)).toContain(`${cssColor('foot-accent')} 0px 2px 0px 0px`);
	});

	// Regression: the ring was see-through and lay over the foot, a muddy strip under the button.
	it('runs the keyboard’s ring round a button and its foot together, behind the foot', async () => {
		const target = frame();
		await noWorld(target);
		await keyboardBefore(target);
		await userEvent.tab();
		const accent = page.getByRole('link', { name: 'Sign in' }).element();
		await expect.poll(() => shadowOf(accent)).toMatch(RING_ROUND_FOOT);
		await Promise.all(accent.getAnimations().map((animation) => animation.finished));
		const shadow = shadowOf(accent);
		expect(shadow.search(FOOT)).toBeLessThan(shadow.search(RING));
		expect(shadow.search(FOOT)).toBeLessThan(shadow.search(RING_ROUND_FOOT));
	});

	// Regression: the chosen one had no foot, which cut a notch in the lower edge of its row.
	it('lets what is chosen into its row, which stands on one foot from end to end', async () => {
		await render(PageTabs, { target: frame(), props: { label: 'Views', tabs: TABS } });
		const [rest, held] = [
			page.getByRole('link', { name: 'Worlds' }).element(),
			page.getByRole('link', { name: 'Trash' }).element(),
		];
		expect(shadowOf(rest)).toMatch(FOOT);
		expect(shadowOf(held)).toMatch(FOOT);
		expect(shadowOf(held)).toMatch(INSET);
		expect(getComputedStyle(held).backgroundColor).toBe(cssColor('well'));
		expect(getComputedStyle(rest).backgroundColor).toBe(cssColor('tile'));
	});

	// Regression: the toast library's own shadow won over ours, so a toast floated with no foot.
	it('stands a toast on its foot, as everything that floats', async () => {
		await render(Toaster);
		notify.success('Image exported');
		await expect.element(page.getByText('Image exported')).toBeVisible();
		const toast = page.getByText('Image exported').element().closest('[data-sonner-toast]');
		if (!toast) throw new Error('no toast shown');
		await expect.poll(() => shadowOf(toast)).toMatch(FOOT);
	});

	it('sets a control in the interface’s face wherever it stands, a page of the site included', async () => {
		const target = frame();
		target.classList.add('font-site');
		await noWorld(target);
		const face = (part: Element) => getComputedStyle(part).fontFamily.split(',')[0]?.trim();
		expect(face(page.getByRole('link', { name: 'Sign in' }).element())).toBe('"Kiln Sans UI"');
		expect(face(page.getByText('This world isn’t in this browser.').element())).toBe('"Kiln Sans"');
	});

	it('opens a menu at once, with nothing fading or growing in', async () => {
		await render(AccountMenu, { account: { id: 'u1', name: 'Ada Lane' }, onsignout: () => {} });
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu).toBeVisible();
		expect(menu.element().getAnimations()).toEqual([]);
		expect(getComputedStyle(menu.element()).opacity).toBe('1');
	});
});
