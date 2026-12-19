import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import WorldTitle from './world-title.svelte';

async function shown(props: {
	name: string;
	onrename?: (name: string) => void;
	onsubtitle?: () => void;
	ondescribe?: () => void;
}) {
	await render(PagePart, { target: frame(), props: { component: WorldTitle, props } });
}

const title = () => page.getByRole('heading', { level: 1 });
const nameButton = (name: string) => page.getByRole('button', { name });
const field = () => page.getByRole('textbox', { name: 'World name' });

describe('the world’s name in the bar', () => {
	it('is plain words for someone who may not rename the world', async () => {
		await shown({ name: 'Hollin' });
		await expect.element(title()).toHaveTextContent('Hollin');
		expect(page.getByRole('button').elements()).toEqual([]);
	});

	it('becomes a field when clicked, its words selected, and Enter gives what was typed', async () => {
		const onrename = vi.fn();
		await shown({ name: 'Hollin', onrename });
		await nameButton('Hollin').click();
		await expect.element(field()).toHaveFocus();
		const input = field().element() as HTMLInputElement;
		expect(input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)).toBe('Hollin');
		await userEvent.keyboard('  The Western Deep {Enter}');
		expect(onrename).toHaveBeenCalledExactlyOnceWith('The Western Deep');
		await expect.element(field()).not.toBeInTheDocument();
	});

	it('gives what was typed when the field is left', async () => {
		const onrename = vi.fn();
		await shown({ name: 'Hollin', onrename });
		await nameButton('Hollin').click();
		await userEvent.keyboard('Gannet Isle');
		(field().element() as HTMLInputElement).blur();
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Gannet Isle');
	});

	it('keeps the name on Escape, when it is emptied, and when it is typed again as it was', async () => {
		const onrename = vi.fn();
		await shown({ name: 'Hollin', onrename });
		await nameButton('Hollin').click();
		await userEvent.keyboard('Cragholm{Escape}');
		await nameButton('Hollin').click();
		await userEvent.keyboard('{Backspace}{Enter}');
		await nameButton('Hollin').click();
		await userEvent.keyboard('Hollin{Enter}');
		expect(onrename).not.toHaveBeenCalled();
		await expect.element(title()).toHaveTextContent('Hollin');
	});

	it('is renamed from the keyboard, which comes back to the name', async () => {
		const onrename = vi.fn();
		await shown({ name: 'Hollin', onrename });
		await userEvent.keyboard('{Tab}{Enter}');
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('Cragholm{Enter}');
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Cragholm');
		await expect.element(nameButton('Hollin')).toHaveFocus();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme, read and typed', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ name: 'Hollin', onrename: () => {} });
		expect((await axe.run(document.body)).violations).toEqual([]);
		await nameButton('Hollin').click();
		await expect.element(field()).toHaveFocus();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('opens a menu of the world’s words where there is more to set, Rename first, renaming in place', async () => {
		const onrename = vi.fn();
		const onsubtitle = vi.fn();
		const ondescribe = vi.fn();
		await shown({ name: 'Hollin', onrename, onsubtitle, ondescribe });
		await nameButton('Hollin').click();
		const items = page
			.getByRole('menuitem')
			.elements()
			.map((item) => item.textContent?.trim());
		expect(items).toEqual(['Rename', 'Edit subtitle...', 'Edit description...']);
		await page.getByRole('menuitem', { name: 'Edit subtitle...' }).click();
		expect(onsubtitle).toHaveBeenCalledOnce();
		await nameButton('Hollin').click();
		await page.getByRole('menuitem', { name: 'Rename' }).click();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('Cragholm{Enter}');
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Cragholm');
		expect(ondescribe).not.toHaveBeenCalled();
	});

	it('leaves the description out of the menu for a world that has none to set', async () => {
		await shown({ name: 'Hollin', onrename: () => {}, onsubtitle: () => {} });
		await nameButton('Hollin').click();
		await expect.element(page.getByRole('menuitem', { name: 'Edit subtitle...' })).toBeVisible();
		expect(page.getByRole('menuitem', { name: 'Edit description...' }).elements()).toHaveLength(0);
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
