// A realm's flag in its Details and the builder that makes it (PLAN D160).
import '../../routes/layout.css';
import { type Flag, paintPolity, placePiece, writeDetails } from '@map/doc';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import PagePart from '../testing/page-part.svelte';
import { villagesEditor } from '../testing/villages';
import DetailsPanel from './details-panel.svelte';
import type { MapThing } from './names';
import PointCue from './point-cue.svelte';

const CANVAS_PX = { width: 1280, height: 720 };
const KM = 1000;
const rules = { rules: { region: { enabled: false } } };

async function shown(open = 'e_west') {
	const editor = await villagesEditor();
	const half = 60 * KM;
	paintPolity(editor.world.session, {
		entityId: 'e_west',
		classId: 'realm',
		name: 'Westmark',
		color: 1,
		strokes: [
			{ id: 'op_w', shape: [Float64Array.of(-half, -half, half, -half, half, half, -half, half)] },
		],
		now: 1,
	});
	placePiece(editor.world.session, {
		entityId: 'e_host',
		featureId: 'f_host',
		classId: 'army',
		name: 'Host',
		at: { x: 0, y: 30 * KM },
	});
	const target = document.body.appendChild(document.createElement('main'));
	target.style.cssText = `position:relative;height:${CANVAS_PX.height}px;width:${CANVAS_PX.width}px`;
	const { unmount } = await render(PagePart, {
		target,
		props: { component: DetailsPanel, props: { editor } },
	});
	onTestFinished(async () => {
		await unmount();
		target.remove();
	});
	editor.openDetails(open);
	return editor;
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const group = (name: string) => page.getByRole('group', { name, exact: true });
const choice = (within: string, name: string) =>
	group(within).getByRole('radio', { name, exact: true });
const flag = (name = 'Westmark') => page.getByRole('img', { name: `Flag of ${name}` });
const TWO_BARS: Flag = { layout: 'two-bars', second: 'white', third: 'black' };

/** Opens a thing's Details, edits them and starts on its flag. */
async function making(open = 'e_west') {
	const editor = await shown(open);
	await button('Edit').click();
	await button('Add flag').click();
	return editor;
}

/** Takes up one of the flag's colors and chooses another for it. */
async function paint(part: string, name: string) {
	await choice('Colors', part).click();
	await choice(`${part} color`, name).click();
}

/** Ends the builder, and saves the Details with the flag in them. */
async function saved() {
	await button('Done').click();
	await button('Save').click();
}

describe('a flag in Details', () => {
	it('is not spoken of until a realm with none is edited, and is no settlement’s or piece’s', async () => {
		const editor = await shown();
		await expect.element(button('Edit')).toBeVisible();
		await expect.element(page.getByText(/flag/i)).not.toBeInTheDocument();
		await button('Edit').click();
		await expect.element(button('Add flag')).toBeVisible();
		for (const id of ['e_holt', 'e_host']) {
			editor.openDetails(id);
			await button('Edit').click();
			await expect.element(button('Save')).toBeVisible();
			await expect.element(button('Add flag')).not.toBeInTheDocument();
		}
	});

	it('is changed from under it, and offered beside the facts’ heading where there is none, which moves nothing', async () => {
		const editor = await shown();
		const tops = () => {
			const facts = page.getByRole('complementary', { name: 'Facts' }).element();
			const latitude = facts.querySelector('[data-field="latitude"]');
			return [facts, latitude].map((each) => each?.getBoundingClientRect().top);
		};
		for (const flagged of [null, TWO_BARS]) {
			writeDetails(editor.world.session, { id: 'e_west', flag: flagged });
			await expect.poll(() => editor.flags.e_west !== undefined).toBe(flagged !== null);
			await expect.element(button('Edit')).toBeVisible();
			const before = tops();
			await button('Edit').click();
			await expect.element(button(flagged ? 'Edit flag' : 'Add flag')).toBeVisible();
			if (flagged) {
				const { bottom } = flag().element().getBoundingClientRect();
				for (const name of ['Edit flag', 'Remove flag'])
					expect(button(name).element().getBoundingClientRect().top).toBeGreaterThan(bottom);
			} else expect(tops()).toEqual(before);
			await button('Cancel').click();
		}
	});

	it('stands over the facts while it is edited and once it is saved, with the rest as one undo step', async () => {
		const editor = await making();
		const steps = editor.history.steps.length;
		await choice('Layout', 'Two bars').click();
		await button('Done').click();
		const facts = page.getByRole('complementary', { name: 'Facts' }).element();
		const { bottom } = flag().element().getBoundingClientRect();
		expect(bottom).toBeLessThan(facts.getBoundingClientRect().top);
		expect(editor.flags).toEqual({});
		await expect.element(button('Edit flag')).toHaveFocus();
		await page.getByLabelText('Name', { exact: true }).fill('Westmarch');
		await button('Save').click();
		expect(editor.flags.e_west).toEqual(TWO_BARS);
		expect(editor.entity('e_west')?.name).toBe('Westmarch');
		expect(editor.history.steps.length).toBe(steps + 1);
		await expect.element(flag('Westmarch')).toBeVisible();
		await expect.element(button('Edit flag')).not.toBeInTheDocument();
	});

	it('is taken away with Remove flag once that is saved, and not when it is canceled', async () => {
		const editor = await shown();
		writeDetails(editor.world.session, { id: 'e_west', flag: TWO_BARS });
		await expect.element(flag()).toBeVisible();
		await button('Edit').click();
		await button('Remove flag').click();
		await expect.element(flag()).not.toBeInTheDocument();
		await button('Cancel').click();
		await expect.element(flag()).toBeVisible();
		await button('Edit').click();
		await button('Remove flag').click();
		await button('Save').click();
		expect(editor.flags).toEqual({});
	});

	it('is only looked at where the world is only viewed', async () => {
		const editor = await shown();
		writeDetails(editor.world.session, { id: 'e_west', flag: TWO_BARS });
		editor.stage = 'view';
		editor.openDetails('e_west');
		await expect.element(flag()).toBeVisible();
		await expect.element(button('Edit')).not.toBeInTheDocument();
	});
});

describe('a flag in the note beside the pointer', () => {
	it('stands by a realm’s name, and by the realm a piece belongs to', async () => {
		const editor = await villagesEditor();
		const { session } = editor.world;
		const at = { x: 0, y: 30 * KM };
		paintPolity(session, {
			entityId: 'e_west',
			classId: 'realm',
			name: 'Westmark',
			color: 1,
			strokes: [{ id: 'op_w', shape: [Float64Array.of(-KM, -KM, KM, -KM, KM, KM, -KM, KM)] }],
			now: 1,
		});
		placePiece(session, {
			entityId: 'e_host',
			featureId: 'f_host',
			classId: 'army',
			name: 'Host',
			at,
			belongs: { field: 'allegiance', polity: 'e_west' },
		});
		editor.stage = 'places';
		await render(EditorPart, { component: PointCue, editor });
		const point = (entityId: string, thing: MapThing) => {
			editor.pointed = { page: at, found: [{ thing, ...at, entityId, rings: [], lines: [] }] };
		};
		const flags = () => document.querySelectorAll('[data-slot="point-cue"] canvas').length;
		point('e_host', { type: 'piece', classId: 'army' });
		await expect.element(page.getByText('Host', { exact: false }).first()).toBeInTheDocument();
		expect(flags()).toBe(0);
		const height = () =>
			document.querySelector('[data-slot="point-cue"]')?.getBoundingClientRect().height;
		const bare = height();
		writeDetails(session, { id: 'e_west', flag: TWO_BARS });
		await expect.poll(flags).toBe(1);
		expect(height()).toBe(bare);
		point('e_west', { type: 'polity', classId: 'realm' });
		await expect.element(page.getByText('Westmark', { exact: false }).first()).toBeInTheDocument();
		expect(flags()).toBe(1);
		const flagged = height();
		writeDetails(session, { id: 'e_west', flag: null });
		await expect.poll(flags).toBe(0);
		expect(height()).toBe(flagged);
	});
});

describe('the flag builder', () => {
	it('takes the place of the page, lists bars before beasts, and passes axe', async () => {
		await making();
		await expect.element(button('Randomize')).toBeVisible();
		await expect.element(page.getByLabelText('Name', { exact: true })).not.toBeInTheDocument();
		const headings = page.getByRole('heading', { level: 3 }).elements();
		expect(headings.map(({ textContent }) => textContent)).toEqual(['Layout', 'Colors', 'Symbol']);
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});

	it('asks for as many colors as the layout shows, and saves them with the realm’s as one undo step', async () => {
		const editor = await making();
		const steps = editor.history.steps.length;
		await expect.element(choice('Colors', 'Second')).not.toBeInTheDocument();
		await choice('Layout', 'Three bars').click();
		await paint('Second', 'Amber');
		await paint('Third', 'Black');
		await paint('First', 'Teal');
		await saved();
		expect(editor.flags.e_west).toEqual({ layout: 'three-bars', second: 2, third: 'black' });
		expect(editor.polities[0]?.color).toBe(4);
		expect(editor.history.steps.length).toBe(steps + 1);
		editor.undo();
		expect([editor.flags, editor.polities[0]?.color]).toEqual([{}, 1]);
	});

	it('keeps a symbol seen as the colors under it change, until its own is chosen', async () => {
		const editor = await making();
		await choice('Symbol', 'Lion').click();
		await choice('Layout', 'Two bars').click();
		await saved();
		expect(editor.flags.e_west?.symbol).toEqual({ id: 'lion', color: 'black', arrangement: 'one' });
		await button('Edit').click();
		await button('Edit flag').click();
		await paint('Symbol', 'Amber');
		await choice('Arrangement', 'Three').click();
		await choice('Kind of layout', 'Crosses').click();
		await choice('Layout', 'Quarters').click();
		await saved();
		expect(editor.flags.e_west?.symbol).toMatchObject({ color: 2, arrangement: 'three' });
		expect(editor.flags.e_west?.layout).toBe('quarters');
	});

	it('takes any color by its code or from the picker, for the flag alone', async () => {
		const editor = await making();
		await choice('Layout', 'Two bars').click();
		const hex = page.getByLabelText('Hex');
		await hex.fill('1d5fbf');
		await choice('Colors', 'Second').click();
		await hex.fill('not a color');
		await paint('Second', 'Gold');
		await expect.element(hex).toHaveValue('#F4C423');
		await button('Color picker').click();
		const slider = (name: string) => page.getByRole('slider', { name }).element() as HTMLElement;
		slider('Saturation and brightness').focus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(hex).not.toHaveValue('#F4C423');
		const darker = hex.element() as HTMLInputElement;
		const before = darker.value;
		slider('Hue').focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(darker.value).not.toBe(before);
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
		await hex.fill('#f2b705');
		await saved();
		expect(editor.flags.e_west).toMatchObject({ first: '#1d5fbf', second: '#f2b705' });
		expect(editor.polities[0]?.color).toBe(1);
	});

	it('takes a short code once the field is left, so that half of a longer one changes nothing', async () => {
		const editor = await making();
		const hex = page.getByLabelText('Hex');
		await hex.fill('#4a7');
		await expect.element(choice('First color', 'Rose')).toBeChecked();
		await hex.fill('#4a7f');
		await userEvent.keyboard('{Enter}');
		await expect.element(choice('First color', 'Rose')).toBeChecked();
		await hex.fill('#4a7');
		await userEvent.keyboard('{Enter}');
		await expect.element(hex).toHaveValue('#44AA77');
		await saved();
		expect(editor.flags.e_west?.first).toBe('#44aa77');
	});

	it('goes with its realm until it is given a color of its own, which the palette tells apart', async () => {
		const editor = await making();
		const hex = page.getByLabelText('Hex');
		const rose = (hex.element() as HTMLInputElement).value;
		// The code it has already, typed again, is no change.
		await hex.fill(rose.slice(0, -1));
		await hex.fill(rose);
		await expect.element(choice('First color', 'Rose')).toBeChecked();
		// Another realm color's code is the flag's alone, and is not marked as the realm's.
		await choice('First color', 'Teal').click();
		await hex.fill(rose);
		await expect.element(choice('First color', 'Rose')).not.toBeChecked();
		await choice('First color', 'Rose').click();
		await expect.element(choice('First color', 'Rose')).toBeChecked();
		await saved();
		expect(editor.flags.e_west?.first).toBeUndefined();
		editor.colorRealm('e_west', 5);
		expect(editor.flagOf('e_west')?.color).toBe(5);
	});

	it('changes no color by opening the picker on it', async () => {
		const editor = await making();
		await button('Color picker').click();
		const names = group('First color').getByRole('radio').elements();
		for (const each of names) {
			const name = each.getAttribute('aria-label') ?? '';
			await choice('First color', name).click();
			await expect.element(choice('First color', name)).toBeChecked();
		}
		expect(names).toHaveLength(30);
		await choice('First color', 'Red').click();
		await saved();
		expect(editor.flags.e_west?.first).toBe('#ce2324');
	});

	it('leaves the realm’s color to whoever changed it meanwhile, unless it was chosen here', async () => {
		const editor = await making();
		await choice('Layout', 'Two bars').click();
		editor.colorRealm('e_west', 7);
		await saved();
		expect(editor.polities[0]?.color).toBe(7);
	});

	it('names a color and a layout beside the pointer, not in the browser’s own note', async () => {
		await making();
		for (const tile of [choice('First color', 'Navy'), choice('Layout', 'Two bars')]) {
			await tile.hover();
			const name = tile.element().getAttribute('aria-label') ?? '';
			await expect
				.poll(() => document.querySelector('[data-slot="reveal"]')?.textContent)
				.toContain(name);
			expect(tile.element().hasAttribute('title')).toBe(false);
		}
	});

	it('makes one at random, and Cancel goes back to the page as it was', async () => {
		const editor = await making();
		for (let i = 0; i < 12; i++) await button('Randomize').click();
		await button('Cancel').click();
		await expect.element(button('Add flag')).toHaveFocus();
		await expect.element(flag()).not.toBeInTheDocument();
		expect([editor.flags, editor.polities[0]?.color]).toEqual([{}, 1]);
	});

	it('stands under its realm’s title in the realm’s color, as it is chosen, and a town’s title on its ground', async () => {
		const editor = await making();
		const band = () => {
			const title = page.getByRole('heading', { level: 2 }).element();
			return getComputedStyle(title.parentElement?.parentElement ?? title).backgroundColor;
		};
		const rose = band();
		await choice('First color', 'Navy').click();
		expect(band()).toBe(rose);
		await choice('First color', 'Teal').click();
		await expect.poll(band).not.toBe(rose);
		const teal = band();
		await saved();
		expect(band()).toBe(teal);
		editor.openDetails('e_holt');
		await expect.element(page.getByRole('region', { name: 'Details of Holt' })).toBeVisible();
		expect([rose, teal]).not.toContain(band());
	});

	it('asks before a changed flag is left', async () => {
		const editor = await making();
		await choice('Layout', 'Two bars').click();
		editor.openDetails('e_holt');
		await expect.element(page.getByRole('alertdialog')).toBeVisible();
		await button('Keep editing').click();
		await expect.element(button('Randomize')).toBeVisible();
		editor.openDetails('e_holt');
		await button('Discard').click();
		await expect.element(page.getByRole('region', { name: 'Details of Holt' })).toBeVisible();
		await expect.element(button('Randomize')).not.toBeInTheDocument();
		expect(editor.flags).toEqual({});
	});

	it('is worked from the keyboard, each row of choices one stop of the Tab key', async () => {
		const editor = await shown();
		await button('Edit').click();
		(button('Add flag').element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(button('Randomize')).toBeVisible();
		(choice('Kind of layout', 'Bars').element() as HTMLElement).focus();
		await userEvent.keyboard('{Tab}');
		await expect.element(choice('Layout', 'Plain')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}{Enter}{Tab}');
		await expect.element(choice('Colors', 'First')).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(choice('First color', 'Rose')).toHaveFocus();
		await userEvent.keyboard('{ArrowLeft}{Enter}');
		await saved();
		expect([editor.flags.e_west?.layout, editor.polities[0]?.color]).toEqual(['two-bars', 7]);
	});

	it('draws a flag with parts from a newer app, and saves it whole but for what is changed', async () => {
		const editor = await shown();
		const newer: Flag = {
			layout: 'gyronny',
			second: 'white',
			third: 'black',
			symbol: { id: 'toaster', color: 3, arrangement: 'orbit' },
		};
		writeDetails(editor.world.session, { id: 'e_west', flag: newer });
		await expect.element(flag()).toBeVisible();
		await button('Edit').click();
		await button('Edit flag').click();
		await choice('First color', 'Blue').click();
		await saved();
		expect(editor.flags.e_west).toEqual(newer);
		expect(editor.polities[0]?.color).toBe(5);
	});
});

describe('a piece’s Details', () => {
	it('show it as the map does, and say whom it belongs to, its color being its bar’s to change', async () => {
		const editor = await shown('e_host');
		await expect.element(page.getByRole('img', { name: 'Army' })).toBeVisible();
		await button('Edit').click();
		await expect.element(page.getByLabelText('Color')).not.toBeInTheDocument();
		await page.getByLabelText('Allegiance').click();
		await page.getByRole('menuitemradio', { name: 'Westmark' }).click();
		await button('Save').click();
		expect(editor.allegianceOf('e_host')?.id).toBe('e_west');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});
});
