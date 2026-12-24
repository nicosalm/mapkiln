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
		expect(headings.map(({ textContent }) => textContent)).toEqual([
			'Layout',
			'Realm color',
			'Symbol',
		]);
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});

	it('asks for as many colors as the layout shows, and saves them with the realm’s as one undo step', async () => {
		const editor = await making();
		const steps = editor.history.steps.length;
		await expect.element(group('Second color')).not.toBeInTheDocument();
		await choice('Layout', 'Three bars').click();
		await choice('Second color', 'Amber').click();
		await choice('Third color', 'Black').click();
		await choice('Realm color', 'Teal').click();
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
		await choice('Symbol color', 'Amber').click();
		await choice('Arrangement', 'Three').click();
		await choice('Kind of layout', 'Crosses').click();
		await choice('Layout', 'Quarters').click();
		await saved();
		expect(editor.flags.e_west?.symbol).toMatchObject({ color: 2, arrangement: 'three' });
		expect(editor.flags.e_west?.layout).toBe('quarters');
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
		await choice('Realm color', 'Teal').click();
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
		await expect.element(choice('Realm color', 'Rose')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await saved();
		expect([editor.flags.e_west?.layout, editor.polities[0]?.color]).toEqual(['two-bars', 2]);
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
		await choice('Realm color', 'Blue').click();
		await saved();
		expect(editor.flags.e_west).toEqual(newer);
		expect(editor.polities[0]?.color).toBe(5);
	});
});

describe('a piece’s Details', () => {
	it('show it as the map does, and give one of no realm a color of its own', async () => {
		const editor = await shown('e_host');
		await expect.element(page.getByRole('img', { name: 'Army' })).toBeVisible();
		await button('Edit').click();
		await page.getByLabelText('Color').click();
		await page.getByRole('menuitemradio', { name: 'Black' }).click();
		await button('Save').click();
		expect(editor.pieceRecords[0]?.tone).toBe('dark');
		await button('Edit').click();
		await page.getByLabelText('Allegiance').click();
		await page.getByRole('menuitemradio', { name: 'Westmark' }).click();
		await expect.element(page.getByLabelText('Color')).not.toBeInTheDocument();
		await button('Save').click();
		expect(editor.allegianceOf('e_host')?.id).toBe('e_west');
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	});
});
