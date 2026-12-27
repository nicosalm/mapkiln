// The app's own styles: axe judges the page as it is drawn.
import '../../routes/layout.css';
import { paintPolity } from '@map/doc';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor, type WorldField } from './editor.svelte';
import WorldDetails from './world-details.svelte';

const LAND_HALF_M = 400_000;
const REALM_HALF_M = 200_000;
const square = (half: number) =>
	Float64Array.from([-half, -half, half, -half, half, half, -half, half]);

/** A square land with a realm on it, its world's Details open. */
async function shown({
	edit,
	views = false,
	...props
}: {
	edit?: WorldField;
	/** Whether the world is only viewed. */
	views?: boolean;
	by?: string;
	listedAs?: string;
} = {}) {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_280, heightPx: 720 };
	editor.setSetting('weather.rain', 0);
	editor.paint({ layer: 'surface', value: 'land' }, [square(LAND_HALF_M)], 20_000);
	paintPolity(editor.world.session, {
		entityId: 'e_caledor',
		classId: 'realm',
		name: 'Caledor',
		color: 1,
		strokes: [{ id: 'op_caledor', shape: [square(REALM_HALF_M)] }],
		now: 0,
	});
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
	if (views) editor.stage = 'view';
	const target = document.body.appendChild(document.createElement('main'));
	target.style.cssText = 'position: relative; width: 1280px; height: 720px';
	const onrename = vi.fn();
	const { unmount } = await render(PagePart, {
		target,
		props: { component: WorldDetails, props: { editor, onrename, ...props } },
	});
	onTestFinished(async () => {
		document.documentElement.classList.remove(DARK_CLASS);
		await unmount();
		target.remove();
	});
	editor.openWorldDetails(edit ? { edit } : {});
	await expect.element(details()).toBeVisible();
	return { editor, onrename };
}

const details = () => page.getByRole('region', { name: /^Details of/ });
const field = (name: string) => details().getByRole('textbox', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const fact = (label: string) =>
	details().getByRole('term').filter({ hasText: label }).element().nextElementSibling?.textContent;

describe('the world’s own Details', () => {
	it.each(['light', DARK_CLASS])(
		'say how large it is and lead to its realms, passing axe in the %s theme',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			const { editor } = await shown();
			expect(fact('Size')).toBe('8,000 km by 4,000 km');
			expect(fact('Land area')).toMatch(/^6\d\d,000 km²$/);
			const rules = { rules: { region: { enabled: false } } };
			expect((await axe.run(document.body, rules)).violations).toEqual([]);
			// Whoever only views it is not told that nobody has described it.
			editor.stage = 'view';
			await expect
				.element(details().getByRole('heading', { name: 'Description' }))
				.not.toBeInTheDocument();
			await details().getByRole('button', { name: 'Caledor' }).click();
			expect(editor.detailsId).toBe('e_caledor');
		},
	);

	it('save a subtitle and a description as one undo step, and the name apart from them', async () => {
		const { editor, onrename } = await shown();
		await button('Add a description').click();
		await expect.element(field(`Description of ${editor.name}`)).toHaveFocus();
		await userEvent.keyboard('Cold seas.');
		await field('Subtitle').fill('The North');
		await field('Name').fill('Hollin');
		await button('Save').click();
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Hollin');
		expect(editor.subtitle).toBe('The North');
		await expect.element(details().getByText('Cold seas.')).toBeVisible();
		await expect.element(button('Edit')).toHaveFocus();
		editor.undo();
		expect(editor.subtitle).toBe('');
		expect(editor.description).toBeUndefined();
	});

	it('open at the name to be typed over, and shut on Escape or once it is given', async () => {
		const { editor, onrename } = await shown({ edit: 'name' });
		await expect.element(field('Name')).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => editor.detailsId).toBeUndefined();
		editor.openWorldDetails({ edit: 'name' });
		await expect.element(field('Name')).toHaveFocus();
		await userEvent.keyboard('Cragholm{Enter}');
		expect(onrename).toHaveBeenCalledExactlyOnceWith('Cragholm');
		await expect.poll(() => editor.detailsId).toBeUndefined();
		expect(editor.detailsAsked).toBeUndefined();
	});

	it('ask before what was typed is lost', async () => {
		const { editor } = await shown({ edit: 'subtitle' });
		await expect.element(field('Subtitle')).toHaveFocus();
		await userEvent.keyboard('The North');
		await button('Close Details').click();
		await expect.element(page.getByRole('alertdialog')).toBeVisible();
		await button('Keep editing').click();
		await expect.element(field('Subtitle')).toHaveValue('The North');
		await button('Close Details').click();
		await button('Discard').click();
		expect(editor.detailsId).toBeUndefined();
		expect(editor.subtitle).toBe('');
	});

	it('are read by a visitor in the gallery’s words where the world has none, with nothing to change', async () => {
		await shown({ views: true, by: 'Ada Lane', listedAs: 'Islands in a cold sea.' });
		await expect.element(details().getByText('Islands in a cold sea.')).toBeVisible();
		expect(fact('By')).toBe('Ada Lane');
		await expect.element(button('Edit')).not.toBeInTheDocument();
	});
});
