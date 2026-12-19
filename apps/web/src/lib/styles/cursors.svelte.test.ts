// The cursor over a control says what a press there does: the hand over what answers one, as
// over a link, and its own where a control has one. Tailwind leaves a button the arrow, and a
// menu's items asked for the arrow outright.
import '../../routes/layout.css';
import Grid3x3Icon from '@lucide/svelte/icons/grid-3x3';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import AccountMenu from '../components/account/account-menu.svelte';
import { Slider } from '../components/ui/slider/index.js';
import { Switch } from '../components/ui/switch/index.js';
import ToolButton from '../editor/tool-button.svelte';
import WorldTitle from '../editor/world-title.svelte';
import PagePart from '../testing/page-part.svelte';

const HAND = 'pointer';
const cursorOver = (control: Element) => getComputedStyle(control).cursor;
const toolButton = (props: Record<string, unknown> = {}) =>
	render(PagePart, {
		props: {
			component: ToolButton,
			props: { label: 'Show grid', icon: Grid3x3Icon, onclick: () => {}, ...props },
		},
	});

describe('the cursor over a control', () => {
	it('is the hand over a button, a switch and a slider', async () => {
		await toolButton();
		expect(cursorOver(page.getByRole('button', { name: 'Show grid' }).element())).toBe(HAND);
		await render(Switch, { 'aria-label': 'Sea ice' });
		expect(cursorOver(page.getByRole('switch', { name: 'Sea ice' }).element())).toBe(HAND);
		await render(Slider, { type: 'single', value: 2, max: 4, thumbLabel: 'Peak size' });
		const thumb = page.getByRole('slider', { name: 'Peak size' }).element();
		expect(cursorOver(thumb)).toBe(HAND);
		expect(cursorOver(thumb.closest('[data-slot="slider"]') ?? thumb)).toBe(HAND);
	});

	it('is the hand over each item of a menu', async () => {
		await render(AccountMenu, { account: { id: 'u1', name: 'Ada Lane' }, onsignout: () => {} });
		await page.getByRole('button', { name: 'Account' }).click();
		for (const item of [
			page.getByRole('menuitem', { name: 'Your worlds' }),
			page.getByRole('menuitem', { name: 'Sign out' }),
			page.getByRole('menuitemradio', { name: 'Dark' }),
		]) {
			await expect.element(item).toBeVisible();
			expect(cursorOver(item.element())).toBe(HAND);
		}
	});

	it('says that a control cannot be pressed now', async () => {
		await toolButton({ label: 'Undo', disabledReason: 'Nothing to undo' });
		expect(cursorOver(page.getByRole('button', { name: 'Undo' }).element())).toBe('not-allowed');
	});

	it('keeps the text cursor over a name that is renamed where it is read', async () => {
		await render(PagePart, {
			props: { component: WorldTitle, props: { name: 'Ashen Fells', onrename: () => {} } },
		});
		expect(cursorOver(page.getByRole('button', { name: 'Ashen Fells' }).element())).toBe('text');
	});
});
