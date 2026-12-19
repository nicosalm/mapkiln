import '../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import { frame } from './landing/test-frame';
import UnavailableButton from './unavailable-button.svelte';

const SAVE = createRawSnippet(() => ({ render: () => '<span>Save</span>' }));
const REASON = 'No changes';

async function shown(unavailable: string | undefined) {
	const pressed = vi.fn();
	await render(PagePart, {
		target: frame(320),
		props: {
			component: UnavailableButton,
			props: { unavailable, onclick: pressed, children: SAVE },
		},
	});
	return { pressed, button: page.getByRole('button', { name: 'Save' }) };
}

describe('a button that may be unavailable', () => {
	it('answers a press while it is available, and says nothing of why it would not', async () => {
		const { pressed, button } = await shown(undefined);
		await button.click();
		expect(pressed).toHaveBeenCalledOnce();
		expect(button.element().getAttribute('aria-disabled')).toBeNull();
	});

	it('stays a stop of the Tab key while unavailable, says why, and ignores a press', async () => {
		const { pressed, button } = await shown(REASON);
		const element = button.element() as HTMLButtonElement;
		expect(element.getAttribute('aria-disabled')).toBe('true');
		expect(element.disabled).toBe(false);
		expect((await axe.run(document.body)).violations).toEqual([]);
		await userEvent.keyboard('{Tab}');
		expect(document.activeElement).toBe(element);
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent)
			.toContain(REASON);
		element.click();
		expect(pressed).not.toHaveBeenCalled();
	});

	it('submits no form while unavailable', async () => {
		const target = frame(320);
		const form = target.appendChild(document.createElement('form'));
		const submitted = vi.fn((event: Event) => event.preventDefault());
		form.addEventListener('submit', submitted);
		await render(PagePart, {
			target: form,
			props: {
				component: UnavailableButton,
				props: { unavailable: REASON, type: 'submit', children: SAVE },
			},
		});
		(page.getByRole('button', { name: 'Save' }).element() as HTMLButtonElement).click();
		expect(submitted).not.toHaveBeenCalled();
	});
});
