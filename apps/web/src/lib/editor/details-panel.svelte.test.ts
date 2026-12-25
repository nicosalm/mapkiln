// The app's own styles: axe judges the Details as they are drawn.
import '../../routes/layout.css';
import { MAX_CUSTOM_FIELDS, placePoint, renameEntity } from '@map/doc';
import axe from 'axe-core';
import { tick } from 'svelte';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import { villagesEditor } from '../testing/villages';
import { latitudeText } from './details';
import DetailsPanel from './details-panel.svelte';

/** A canvas as wide as a laptop's, which Details stand in the middle of, beside the outline. */
const CANVAS_PX = { width: 1280, height: 720 };

async function shown() {
	const editor = await villagesEditor();
	const target = document.body.appendChild(document.createElement('main'));
	target.style.position = 'relative';
	target.style.height = `${CANVAS_PX.height}px`;
	target.style.width = `${CANVAS_PX.width}px`;
	const { unmount } = await render(PagePart, {
		target,
		props: { component: DetailsPanel, props: { editor } },
	});
	onTestFinished(async () => {
		await unmount();
		target.remove();
	});
	editor.openDetails('e_holt');
	await expect.element(details()).toBeVisible();
	return editor;
}

/** The panel's width in a window 1,024 px wide. The name and the buttons do not fit side by side in it. */
const NARROW_PANEL_PX = 400;
const details = () => page.getByRole('region', { name: 'Details of Holt' });
const rules = { rules: { region: { enabled: false } } };

describe('a thing’s Details', () => {
	it('reads first, with nothing written yet, and passes axe', async () => {
		await shown();
		await expect.element(details().getByRole('heading', { name: 'Holt' })).toBeVisible();
		await expect.element(details().getByText('No description yet.')).toBeVisible();
		expect(details().getByRole('textbox').elements()).toEqual([]);
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});

	// Regression: the field's border and padding pushed the words in and down, and broke their lines anew.
	it('keeps a description’s words where they were read as editing begins', async () => {
		const editor = await shown();
		const sentence = 'The harbor freezes over every winter, and the fleet waits in the sound. ';
		editor.saveDetails('e_holt', {
			fields: {},
			description: [{ text: `${sentence.repeat(3).trim()}\n\n${sentence.trim()}` }],
		});
		/** Where each word stands, however the page breaks the text up. */
		const words = (slot: string) => {
			const written = document.querySelector(`[data-slot="${slot}"]`);
			if (!written) return [];
			const walker = document.createTreeWalker(written, NodeFilter.SHOW_TEXT);
			const found: { word: string; left: number; top: number }[] = [];
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				for (const { 0: word, index } of (node.textContent ?? '').matchAll(/\S+/g)) {
					const range = document.createRange();
					range.setStart(node, index);
					range.setEnd(node, index + word.length);
					const { left, top } = range.getBoundingClientRect();
					found.push({ word, left: Math.round(left), top: Math.round(top) });
				}
			}
			return found;
		};
		await expect.poll(() => words('details-description').length).toBeGreaterThan(0);
		// Its face may still be on its way, and one drawn in its place is not quite as wide.
		await document.fonts.ready;
		const read = words('details-description');
		await details().getByRole('button', { name: 'Edit', exact: true }).click();
		await expect.poll(() => words('description-field').length).toBe(read.length);
		expect(words('description-field')).toEqual(read);
	});

	// Regression: in a narrow panel the buttons used most of the row, and the name was cut to a few letters.
	it('puts the name on its own row when the panel is narrow', async () => {
		await shown();
		const heading = () => details().getByRole('heading', { name: 'Holt' }).element();
		const close = () => details().getByRole('button', { name: 'Close Details' }).element();
		const rowOf = (element: Element) => element.getBoundingClientRect();
		// In a wide panel the name is beside the buttons.
		expect(rowOf(heading()).top).toBeLessThan(rowOf(close()).bottom);
		const panel = details().element() as HTMLElement;
		panel.style.maxWidth = `${NARROW_PANEL_PX}px`;
		await expect.poll(() => rowOf(heading()).top).toBeGreaterThanOrEqual(rowOf(close()).bottom);
		// The name has most of the panel's width, with no button beside it.
		expect(rowOf(heading()).width).toBeGreaterThan(NARROW_PANEL_PX / 2);
	});

	it('shows the latitude where its name stands, read from the map and never a field', async () => {
		const editor = await shown();
		const holt = editor.entity('e_holt');
		expect(holt).toBeDefined();
		const latitude = holt && latitudeText(editor.latitudeOf(holt));
		expect(latitude).toMatch(/^\d+° [NS]$|^0°$/);
		const row = () => details().element().querySelector('[data-field="latitude"]');
		await expect.poll(() => row()?.textContent).toBe(latitude);
		await details().getByRole('button', { name: 'Edit' }).click();
		expect(details().getByLabelText('Latitude').elements()).toEqual([]);
		expect(row()?.textContent).toBe(latitude);
	});

	// Regression: a mention's preview said less of its thing than the cue on the map did, and no facts.
	it('previews a mentioned thing as the map’s cue tells of it: its kind, its description, its facts', async () => {
		const editor = await shown();
		editor.saveDetails('e_wick', {
			fields: { population: { number: 800 } },
			description: [{ text: 'A fishing village.' }],
		});
		editor.saveDetails('e_holt', {
			fields: {},
			description: [{ text: 'Upriver from ' }, { mention: 'e_wick', name: 'Wick' }, { text: '.' }],
		});
		const link = details().getByRole('button', { name: 'Wick', exact: true });
		await expect.element(link).toBeVisible();
		await link.hover();
		const reveal = () => document.querySelector('[data-slot="reveal"]');
		await expect
			.poll(() => reveal()?.textContent?.replace(/\s+/g, ' ').trim())
			.toBe('Wick, village A fishing village. Population 800');
	});

	// Regression: a field naming a thing, and a row of what names a thing, led to it with no preview.
	it('previews the thing a field names, and each thing that names it, as a mention does', async () => {
		const editor = await shown();
		editor.saveDetails('e_wick', {
			fields: { population: { number: 800 } },
			description: [{ text: 'A fishing village.' }],
		});
		editor.saveDetails('e_holt', {
			fields: { partOf: { entity: 'e_wick', name: 'Wick' } },
			description: [{ text: 'A mill town.' }],
		});
		const revealed = () =>
			document.querySelector('[data-slot="reveal"]')?.textContent?.replace(/\s+/g, ' ').trim();
		const field = details().getByRole('button', { name: 'Wick', exact: true });
		await field.hover();
		await expect.poll(revealed).toBe('Wick, village A fishing village. Population 800');
		await field.click();
		const constituent = page
			.getByRole('region', { name: 'Details of Wick' })
			.getByRole('button', { name: 'Holt', exact: true });
		await constituent.hover();
		await expect.poll(revealed).toBe('Holt, village A mill town. Part of Wick');
	});

	// Regression: the clamp on a preview's description never took, since its blocks stood in a flex
	// column, so a long description made the preview as tall as the description.
	it('previews no more than the first lines of a long description', async () => {
		const SHOWN_LINES = 4;
		const editor = await shown();
		const sentence =
			'The harbor freezes over every winter, and the fleet waits in the sound until the thaw. ';
		editor.saveDetails('e_wick', {
			fields: {},
			description: [{ text: `${sentence.repeat(6)}\n\n${sentence.repeat(6)}` }],
		});
		editor.saveDetails('e_holt', {
			fields: {},
			description: [{ mention: 'e_wick', name: 'Wick' }],
		});
		await details().getByRole('button', { name: 'Wick', exact: true }).hover();
		const shownText = () =>
			document.querySelector<HTMLElement>('[data-slot="reveal"] [data-slot="summary-description"]');
		await expect.poll(shownText).not.toBeNull();
		const box = shownText();
		if (!box) throw new Error('no description in the preview');
		const { lineHeight, paddingTop } = getComputedStyle(box);
		const lines =
			(box.clientHeight - Number.parseFloat(paddingTop)) / Number.parseFloat(lineHeight);
		expect(Math.round(lines)).toBe(SHOWN_LINES);
		expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
	});

	it('sets a description as its Markdown says, and what looks like HTML as the words typed', async () => {
		const editor = await shown();
		editor.saveDetails('e_holt', {
			fields: {},
			description: [
				{ text: '## History\nA **ford** town.\n\n- Walled\n- Bridged\n\n<b>not bold</b>' },
			],
		});
		const described = () => details().element().querySelector('[data-slot="description-text"]');
		await expect.poll(() => described()?.querySelector('h4')?.textContent).toBe('History');
		const text = described();
		expect(text?.querySelector('strong')?.textContent).toBe('ford');
		expect([...(text?.querySelectorAll('ul li') ?? [])].map((item) => item.textContent)).toEqual([
			'Walled',
			'Bridged',
		]);
		expect(text?.querySelector('b')).toBeNull();
		expect(text?.textContent).toContain('<b>not bold</b>');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});

	// Regression: a mention that could be previewed was drawn with a space after it, before any comma or period.
	it('sets a mention close against the punctuation after it', async () => {
		const editor = await shown();
		editor.saveDetails('e_holt', {
			fields: {},
			description: [
				{ text: 'Upriver from ' },
				{ mention: 'e_wick', name: 'Wick' },
				{ text: ', by the ford.' },
			],
		});
		await expect
			.poll(() =>
				details().element().querySelector('[data-slot="description-text"]')?.textContent?.trim(),
			)
			.toBe('Upriver from Wick, by the ford.');
	});

	// Regression: any change to the world put the highlight back on the first name offered.
	it('keeps the name about to be mentioned while the world changes', async () => {
		const editor = await shown();
		const { session } = editor.world;
		placePoint(session, {
			entityId: 'e_aldbury',
			featureId: 'f_aldbury',
			kind: 'settlement',
			classId: 'village',
			name: 'Aldbury',
			at: { x: 0, y: 100_000 },
		});
		await details().getByRole('button', { name: 'Edit', exact: true }).click();
		const written = () => document.querySelector<HTMLElement>('[data-slot="description-field"]');
		await expect.poll(written).toBeTruthy();
		written()?.focus();
		await userEvent.keyboard('@');
		const chosen = () => written()?.getAttribute('aria-activedescendant');
		await expect.poll(chosen).toMatch(/e_aldbury$/);
		await userEvent.keyboard('{ArrowDown}');
		await expect.poll(chosen).toMatch(/e_wick$/);
		renameEntity(session, { id: 'e_holt', name: 'Holtbury' });
		await tick();
		expect(chosen()).toMatch(/e_wick$/);
	});

	it('turns into fields on Edit, and Save writes them as one undo step', async () => {
		const editor = await shown();
		const steps = editor.world.session.undo.undoStack.length;
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Population').fill('12500');
		await details().getByLabelText('Leadership').fill('Lady Wren');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
		await details().getByRole('button', { name: 'Save' }).click();
		expect(editor.entity('e_holt')?.fields).toEqual({
			population: { number: 12500 },
			ruler: { text: 'Lady Wren' },
		});
		expect(editor.world.session.undo.undoStack.length).toBe(steps + 1);
		await expect.poll(() => details().element().textContent).toContain('12,500');
	});

	it('renames a village and makes it a town, its title showing both before they are saved', async () => {
		const editor = await shown();
		const steps = editor.world.session.undo.undoStack.length;
		const title = () => details().getByRole('heading', { level: 2 }).element();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Name', { exact: true }).fill('Holtbury');
		await details().getByRole('button', { name: 'Type' }).click();
		await page.getByRole('menuitemradio', { name: 'Town' }).click();
		await expect.poll(() => title().textContent?.trim()).toBe('Holtbury');
		await expect.poll(() => title().previousElementSibling?.textContent).toBe('Town');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
		expect(editor.entity('e_holt')?.name).toBe('Holt');
		await details().getByLabelText('Population').fill('4200');
		await details().getByRole('button', { name: 'Save' }).click();
		expect(editor.entity('e_holt')).toMatchObject({
			name: 'Holtbury',
			fields: { population: { number: 4200 } },
		});
		expect(editor.points.find(({ id }) => id === 'e_holt')?.classId).toBe('town');
		expect(editor.world.session.undo.undoStack.length).toBe(steps + 1);
		editor.undo();
		expect(editor.entity('e_holt')?.name).toBe('Holt');
		expect(editor.points.find(({ id }) => id === 'e_holt')?.classId).toBe('village');
	});

	it('saves no thing without a name, and leaves the name and the type as they were on Cancel', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		const name = details().getByLabelText('Name', { exact: true });
		await name.fill('  ');
		await expect.element(details().getByText('Enter a name.')).toBeVisible();
		await expect.element(details().getByRole('button', { name: 'Save' })).toBeDisabled();
		await name.fill('Holtbury');
		await details().getByRole('button', { name: 'Type' }).click();
		await page.getByRole('menuitemradio', { name: 'Landmark' }).click();
		await details().getByRole('button', { name: 'Cancel' }).click();
		await expect
			.element(details().getByRole('heading', { name: 'Holt', exact: true }))
			.toBeVisible();
		expect(editor.entity('e_holt')).toMatchObject({ name: 'Holt', type: 'settlement' });
	});

	it('says a number field holds no number, and saves nothing until it does', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Population').fill('many');
		await expect.element(details().getByRole('alert')).toBeVisible();
		await expect.element(details().getByRole('button', { name: 'Save' })).toBeDisabled();
		expect(editor.entity('e_holt')?.fields).toBeUndefined();
	});

	// Regression: a description that mentions a name was filled again on every change of the world,
	// and took the keyboard from the field being typed in.
	it('keeps the keyboard in a field while the world changes', async () => {
		const editor = await shown();
		editor.saveDetails('e_holt', {
			fields: {},
			description: [{ text: 'Upriver from ' }, { mention: 'e_wick', name: 'Wick' }],
		});
		await details().getByRole('button', { name: 'Edit' }).click();
		const population = details().getByLabelText('Population');
		await population.fill('12');
		renameEntity(editor.world.session, { id: 'e_wick', name: 'Wickham' });
		await expect.poll(() => editor.entity('e_wick')?.name).toBe('Wickham');
		await tick();
		await expect.element(population).toHaveFocus();
		await userEvent.keyboard('5');
		await expect.element(population).toHaveValue('125');
	});

	it('leaves what was typed on Cancel', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Leadership').fill('Lady Wren');
		await details().getByRole('button', { name: 'Cancel' }).click();
		expect(editor.entity('e_holt')?.fields).toBeUndefined();
		expect(details().getByRole('textbox').elements()).toEqual([]);
	});

	it('closes from the keyboard, and asks first where edits are unsaved', async () => {
		const editor = await shown();
		(details().getByRole('button', { name: 'Edit' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await details().getByLabelText('Leadership').fill('Lady Wren');
		editor.closeDetails();
		await expect
			.element(page.getByRole('alertdialog', { name: 'Discard unsaved changes?' }))
			.toBeVisible();
		await page.getByRole('button', { name: 'Keep editing' }).click();
		expect(editor.detailsId).toBe('e_holt');
		editor.closeDetails();
		await page.getByRole('button', { name: 'Discard' }).click();
		expect(editor.detailsId).toBeUndefined();
		expect(editor.entity('e_holt')?.fields).toBeUndefined();
	});

	it('puts the keyboard on the description on Edit, and back on Edit after Cancel or Save', async () => {
		await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await expect
			.element(details().getByRole('textbox', { name: 'Description of Holt' }))
			.toHaveFocus();
		await details().getByRole('button', { name: 'Cancel' }).click();
		await expect.element(details().getByRole('button', { name: 'Edit' })).toHaveFocus();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Leadership').fill('Lady Wren');
		await details().getByRole('button', { name: 'Save' }).click();
		await expect.element(details().getByRole('button', { name: 'Edit' })).toHaveFocus();
	});

	// Regression: Escape with unsaved edits did nothing, where closing them in any other way asked.
	it('asks before Escape lets unsaved edits go', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByLabelText('Leadership').fill('Lady Wren');
		(details().getByRole('button', { name: 'Cancel' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Escape}');
		await expect
			.element(page.getByRole('alertdialog', { name: 'Discard unsaved changes?' }))
			.toBeVisible();
		await page.getByRole('button', { name: 'Keep editing' }).click();
		expect(editor.detailsId).toBe('e_holt');
	});

	// Regression: in View the fields stayed open, and Save let what was typed go without a word.
	it('reads again where the world can no longer be edited', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		editor.stage = 'view';
		await expect.poll(() => details().getByRole('textbox').elements()).toEqual([]);
		await expect.element(details().getByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
	});

	it('refuses a field of a label the thing has already, saying why', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByRole('button', { name: 'Add field' }).click();
		const dialog = page.getByRole('dialog', { name: 'Add field' });
		await dialog.getByLabelText('Label').fill('leadership');
		await expect
			.element(dialog.getByText('Holt already has a field called leadership.'))
			.toBeVisible();
		await expect
			.element(dialog.getByRole('button', { name: 'Add field' }))
			.toHaveAttribute('aria-disabled', 'true');
		(dialog.getByRole('button', { name: 'Add field' }).element() as HTMLElement).click();
		await expect.element(dialog).toBeVisible();
		expect(editor.customFields).toEqual([]);
	});

	// Regression: Add field failed without a word once the world held its most fields of its own.
	it('says why Add field cannot be pressed once the world holds its most fields', async () => {
		const editor = await shown();
		for (let i = 0; i < MAX_CUSTOM_FIELDS; i++)
			editor.addField({ label: `Field ${i}`, type: 'text', scope: { entity: 'e_wick' } });
		await details().getByRole('button', { name: 'Edit' }).click();
		const add = details().getByRole('button', { name: 'Add field' });
		await expect.element(add).toHaveAttribute('aria-disabled', 'true');
		(add.element() as HTMLElement).click();
		await expect.element(page.getByRole('dialog', { name: 'Add field' })).not.toBeInTheDocument();
		await add.hover();
		await expect
			.element(page.getByText(`A world can have up to ${MAX_CUSTOM_FIELDS} custom fields.`))
			.toBeVisible();
	});

	it('adds a field of the world’s own for every village from Add field', async () => {
		const editor = await shown();
		await details().getByRole('button', { name: 'Edit' }).click();
		await details().getByRole('button', { name: 'Add field' }).click();
		const dialog = page.getByRole('dialog', { name: 'Add field' });
		await dialog.getByLabelText('Label').fill('Guild');
		await expect.element(dialog.getByRole('radio', { name: 'Every village' })).toBeChecked();
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
		await dialog.getByRole('button', { name: 'Add field' }).click();
		expect(editor.customFields).toEqual([
			expect.objectContaining({
				label: 'Guild',
				type: 'text',
				scope: { type: 'settlement', classId: 'village' },
			}),
		]);
		await expect.element(details().getByLabelText('Guild')).toBeVisible();
	});
});
