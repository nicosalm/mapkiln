// The app's own styles: where the pointer and the tags sit, and what takes a click, is CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { KEY_POINTER_LEAP_PX, KEY_POINTER_STEP_PX } from './config';
import { Editor } from './editor.svelte';
import MapCanvas from './map-canvas.svelte';
import { type Point, screenToWorld } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const BARE = { x: 150_000, y: 0 };
/** Close enough that the forest is many steps of the keyboard's pointer across. */
const MAGNIFICATION = 16;
/**
 * A tag stands on a whole pixel, and all the tags are moved together by whole pixels: each is
 * within this of where its name stands.
 */
const TAG_WITHIN_PX = 1;

function square({ x, y }: Point, half: number): Float64Array {
	return Float64Array.from([
		x - half,
		y - half,
		x + half,
		y - half,
		x + half,
		y + half,
		x - half,
		y + half,
	]);
}

async function derived(editor: Editor): Promise<void> {
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
}

/** A rainless land with a forest, seen close, with one point of it in the middle of the canvas. */
async function shown(center: Point = BARE): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	const page = editor.pageOf(center);
	editor.view = { centerX: page.x, centerY: page.y, magnification: MAGNIFICATION };
	render(MapCanvas, { editor, spaceHeld: false });
	return editor;
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const field = (name: string) => page.getByRole('textbox', { name, exact: true });
const tag = (name: string) => page.getByRole('button', { name, exact: true, includeHidden: true });
const cue = () => document.querySelector('[data-slot="point-cue"]')?.textContent?.trim();
const keyPointer = () => document.querySelector<HTMLElement>('[data-slot="key-pointer"]');
const focusCanvas = () => (canvas().element() as HTMLElement).focus();

async function nameByKeyboard(text: string, noun = 'land'): Promise<void> {
	focusCanvas();
	await userEvent.keyboard('{ArrowRight}{Enter}');
	await expect.element(field(`Name this ${noun}`)).toHaveFocus();
	await userEvent.keyboard(`${text}{Enter}`);
}

describe('map canvas, naming', () => {
	it('takes the keyboard: the arrows move a pointer that says what it is over', async () => {
		const editor = await shown();
		expect(keyPointer()).toBeNull();
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Name this land');
		const { widthPx, heightPx } = editor.viewport;
		const at = keyPointer()?.getBoundingClientRect();
		const host = canvas().element().getBoundingClientRect();
		expect((at?.left ?? 0) + (at?.width ?? 0) / 2 - host.left).toBeCloseTo(
			widthPx / 2 + KEY_POINTER_STEP_PX,
			0,
		);
		expect((at?.top ?? 0) + (at?.height ?? 0) / 2 - host.top).toBeCloseTo(heightPx / 2, 0);
		// The keyboard gone elsewhere, its pointer goes too, and says no more.
		(canvas().element() as HTMLElement).blur();
		await expect.poll(() => keyPointer()).toBeNull();
		expect(editor.pointed).toBeUndefined();
	});

	it('moves the map under the pointer at the canvas’s edge, so the pointer reaches all of it', async () => {
		const editor = await shown();
		focusCanvas();
		const before = editor.view.centerX;
		const leaps = Math.ceil(editor.viewport.widthPx / 2 / KEY_POINTER_LEAP_PX) + 2;
		await userEvent.keyboard(`{Shift>}${'{ArrowRight}'.repeat(leaps)}{/Shift}`);
		expect(editor.view.centerX).toBeGreaterThan(before);
		const at = keyPointer()?.getBoundingClientRect();
		expect((at?.left ?? 0) + (at?.width ?? 0) / 2).toBeLessThanOrEqual(
			canvas().element().getBoundingClientRect().right,
		);
	});

	it('names what the pointer is over on Enter, and shows the name as a tag', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
		await expect.element(tag('Aldmark')).toBeInTheDocument();
		await expect.element(field('Name this land')).not.toBeInTheDocument();
		// The keyboard is back on the map, and what was named is selected.
		await expect.element(canvas()).toHaveFocus();
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
	});

	it('gives up a name on Escape, and keeps what was typed when the field is left', async () => {
		const editor = await shown();
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Nowhere{Escape}');
		await expect.element(field('Name this land')).not.toBeInTheDocument();
		expect(editor.entities).toEqual([]);
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Aldmark');
		(field('Name this land').element() as HTMLElement).blur();
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
	});

	it('renames the selected name on F2 and removes it on Delete', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{F2}');
		const renaming = field('Name of this land');
		await expect.element(renaming).toHaveFocus();
		await expect.element(renaming).toHaveValue('Aldmark');
		// Its tag makes way for the field while the name is typed.
		await expect.element(tag('Aldmark')).not.toBeInTheDocument();
		await userEvent.keyboard('Eldmark{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Eldmark']);
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{Delete}');
		expect(editor.entities).toEqual([]);
		await expect.element(tag('Eldmark')).not.toBeInTheDocument();
	});

	it('says which of the things under the pointer a name is for, and names the one chosen', async () => {
		const editor = await shown(WEST);
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.element(field('Name this forest')).toHaveFocus();
		const choice = (name: string) => page.getByRole('radio', { name, exact: true });
		await expect.element(choice('Forest')).toBeChecked();
		await choice('Land').click();
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Aldmark{Enter}');
		await expect.poll(() => editor.entities).toMatchObject([{ type: 'landmass', name: 'Aldmark' }]);
	});

	it('selects a name by a click on its tag, and types another for it on a second', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		editor.select(undefined);
		await tag('Aldmark').click();
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
		await tag('Aldmark').dblClick();
		await expect.element(field('Name of this land')).toHaveFocus();
	});

	it('keeps the tags out of the way while the land is shaped: dimmed, and not for clicking', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		const style = () => getComputedStyle(tag('Aldmark').element());
		expect(style().pointerEvents).toBe('auto');
		editor.stage = 'terrain';
		await expect.poll(() => style().pointerEvents).toBe('none');
		expect(Number(style().opacity)).toBeLessThan(1);
		// The keyboard has nothing to do there: no tool of that stage points, so the canvas takes no focus.
		await expect.element(canvas()).not.toHaveAttribute('tabindex');
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		expect(keyPointer()).toBeNull();
	});

	it('has no accessibility violations, with a name on the map and another being typed', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.element(tag('Aldmark')).toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.rename();
		await expect.element(field('Name of this land')).toHaveFocus();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

/** The mouse, as the browser numbers it: a pointer it always knows, so a press with it can be held. */
const MOUSE = 1;

/** A pointer event at a point of the canvas, given in its own pixels. */
function pointer(type: string, target: Element, at: Point): void {
	const host = canvas().element().getBoundingClientRect();
	target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerId: MOUSE,
			pointerType: 'mouse',
			isPrimary: true,
			button: 0,
			buttons: type === 'pointerup' ? 0 : 1,
			clientX: host.left + at.x,
			clientY: host.top + at.y,
		}),
	);
}

/** A brush stroke round a point of the ground: a closed loop, so its inside is painted too. */
function strokeRound(editor: Editor, ground: Point, radiusPx = 60): void {
	const STEPS = 24;
	const middle = editor.screenOf(ground);
	const host = canvas().element();
	const at = (step: number) => {
		const angle = (step / STEPS) * Math.PI * 2;
		return {
			x: middle.x + Math.cos(angle) * radiusPx,
			y: middle.y + Math.sin(angle) * radiusPx,
		};
	};
	pointer('pointerdown', host, at(0));
	for (let step = 1; step <= STEPS; step++) pointer('pointermove', host, at(step));
	pointer('pointerup', host, at(STEPS));
}

/** Where a name's tag stands, in the canvas's own pixels. */
function tagAt(name: string): Point {
	const at = tag(name).element().getBoundingClientRect();
	const host = canvas().element().getBoundingClientRect();
	return { x: at.left + at.width / 2 - host.left, y: at.top + at.height / 2 - host.top };
}

/** Takes a name's tag from where it stands to a point of the canvas, and lets it go there. */
function dragTag(name: string, to: Point): void {
	const element = tag(name).element();
	const start = tagAt(name);
	pointer('pointerdown', element, start);
	pointer('pointermove', element, { x: (start.x + to.x) / 2, y: (start.y + to.y) / 2 });
	pointer('pointermove', element, to);
	pointer('pointerup', element, to);
}

describe('map canvas, areas', () => {
	const FIELD = 'Name this area';
	/** The loop an area is painted round, and points well inside and well outside it. */
	const LOOP_PX = 60;
	const INSIDE_PX = { x: LOOP_PX / 3, y: -LOOP_PX / 4 };
	const OUTSIDE_PX = { x: LOOP_PX * 3, y: 0 };

	/** A point of the canvas that far from where a point of the ground is drawn. */
	function beside(editor: Editor, ground: Point, by: Point): Point {
		const at = editor.screenOf(ground);
		return { x: at.x + by.x, y: at.y + by.y };
	}

	/** An area painted round the land's bare middle and named, with Select in hand to point at it. */
	async function named(text: string): Promise<{ editor: Editor; id: string }> {
		const editor = await painting();
		strokeRound(editor, BARE, LOOP_PX);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard(`${text}{Enter}`);
		await derived(editor);
		editor.tool = 'select';
		await expect.element(canvas()).toHaveAttribute('tabindex', '0');
		return { editor, id: editor.entities[0]?.id ?? '' };
	}

	/** The Area tool in hand, on a canvas that has taken its size: strokes are aimed by it. */
	async function painting(): Promise<Editor> {
		const editor = await shown();
		const host = canvas().element().getBoundingClientRect();
		await expect
			.poll(() => editor.viewport)
			.toEqual({ widthPx: host.width, heightPx: host.height });
		editor.tool = 'zone';
		return editor;
	}

	it('paints an area by a stroke, takes its name where the ground is, and shows it as a tag', async () => {
		const editor = await painting();
		strokeRound(editor, BARE);
		await expect.element(field(FIELD)).toHaveFocus();
		expect(editor.entities).toEqual([]);
		// What the brush drew stays in view while the name is typed.
		expect(editor.trailRings?.length).toBeGreaterThan(0);
		const typedAt = field(FIELD).element().getBoundingClientRect();
		await userEvent.keyboard('Hyrule Field{Enter}');
		await expect
			.poll(() => editor.entities)
			.toMatchObject([{ type: 'zone', name: 'Hyrule Field' }]);
		await expect.element(field(FIELD)).not.toBeInTheDocument();
		await derived(editor);
		await expect.element(tag('Hyrule Field')).toBeInTheDocument();
		// The tag stands where the name was typed, in the middle of the loop.
		const stands = tag('Hyrule Field').element().getBoundingClientRect();
		expect(
			Math.abs(stands.left + stands.width / 2 - (typedAt.left + typedAt.width / 2)),
		).toBeLessThanOrEqual(TAG_WITHIN_PX);
		expect(
			Math.abs(stands.top + stands.height / 2 - (typedAt.top + typedAt.height / 2)),
		).toBeLessThanOrEqual(TAG_WITHIN_PX);
		const middle = editor.screenOf(BARE);
		const host = canvas().element().getBoundingClientRect();
		expect(Math.abs(stands.left + stands.width / 2 - host.left - middle.x)).toBeLessThan(8);
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
		expect(editor.trailRings).toBeUndefined();
	});

	it('gives the ground up on Escape, and makes nothing of it', async () => {
		const editor = await painting();
		const { revision } = editor;
		strokeRound(editor, BARE);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('Nowhere{Escape}');
		await expect.element(field(FIELD)).not.toBeInTheDocument();
		expect(editor.entities).toEqual([]);
		expect(editor.revision).toBe(revision);
		expect(editor.trailRings).toBeUndefined();
	});

	it('keeps the ground waiting when the field is left with nothing typed, and takes further strokes into it', async () => {
		const editor = await painting();
		strokeRound(editor, BARE, 40);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(field(FIELD)).toHaveFocus();
		(field(FIELD).element() as HTMLElement).blur();
		await expect.element(field(FIELD)).toBeInTheDocument();
		expect(editor.entities).toEqual([]);
		// Another stroke joins the same ground, and the keyboard is back on the name.
		strokeRound(editor, { x: BARE.x + 20_000, y: BARE.y }, 40);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('The Marches{Enter}');
		await expect
			.poll(() => editor.zones)
			.toMatchObject([{ ops: [{ adds: true }, { adds: true }] }]);
		expect(editor.entities).toHaveLength(1);
	});

	it('keeps what was typed when a stroke takes the keyboard from the field: the stroke joins the ground', async () => {
		const editor = await painting();
		strokeRound(editor, BARE, 40);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('Hyrule');
		// A press on the map begins a stroke, and the field loses the keyboard to it.
		const host = canvas().element();
		const next = editor.screenOf({ x: BARE.x + 20_000, y: BARE.y });
		pointer('pointerdown', host, next);
		(field(FIELD).element() as HTMLElement).blur();
		pointer('pointermove', host, { x: next.x + 30, y: next.y });
		pointer('pointerup', host, { x: next.x + 30, y: next.y });
		await expect.element(field(FIELD)).toHaveFocus();
		await expect.element(field(FIELD)).toHaveValue('Hyrule');
		expect(editor.entities).toEqual([]);
		await userEvent.keyboard(' Field{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Hyrule Field']);
		expect(editor.zones[0]?.ops).toHaveLength(2);
	});

	it('gives what was typed when the field is left for anything but a stroke', async () => {
		const editor = await painting();
		strokeRound(editor, BARE, 40);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('Hyrule Field');
		(field(FIELD).element() as HTMLElement).blur();
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Hyrule Field']);
		// The next stroke is another area's ground, with a name of its own to type.
		strokeRound(editor, { x: BARE.x + 40_000, y: BARE.y }, 40);
		await expect.element(field(FIELD)).toHaveFocus();
		await expect.element(field(FIELD)).toHaveValue('');
		expect(editor.entities).toHaveLength(1);
	});

	it('says an area’s name under the pointer, and puts its name where its tag is dragged on its own ground', async () => {
		const { editor, id } = await named('Hyrule Field');
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Hyrule Field, area');
		const before = editor.places.get(id);
		const { revision } = editor;
		// Off its ground there is nowhere to put it: nothing changes.
		dragTag('Hyrule Field', beside(editor, BARE, OUTSIDE_PX));
		await expect.poll(() => editor.selectedId).toBe(id);
		await expect.poll(() => editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
		const to = beside(editor, BARE, INSIDE_PX);
		const ground = editor.groundPoint(
			screenToWorld(to, editor.view, editor.bounds, editor.viewport),
		);
		dragTag('Hyrule Field', to);
		await expect.poll(() => editor.revision).toBe(revision + 1);
		await derived(editor);
		const after = editor.places.get(id);
		expect(after?.x).toBeCloseTo(ground.x, -2);
		expect(after?.y).toBeCloseTo(ground.y, -2);
		// The tag stands where it was let go.
		await expect.poll(() => Math.abs(tagAt('Hyrule Field').x - to.x)).toBeLessThan(2);
		expect(Math.abs(tagAt('Hyrule Field').y - to.y)).toBeLessThan(2);
		editor.undo();
		await derived(editor);
		expect(editor.places.get(id)).toEqual(before);
	});

	it('says where an area’s name can go and where it cannot, while its tag is taken along', async () => {
		const { editor } = await named('Hyrule Field');
		const element = tag('Hyrule Field').element();
		pointer('pointerdown', element, tagAt('Hyrule Field'));
		pointer('pointermove', element, beside(editor, BARE, OUTSIDE_PX));
		await expect.poll(() => cue()).toBe('Outside Hyrule Field');
		await expect.poll(() => getComputedStyle(canvas().element()).cursor).toBe('not-allowed');
		pointer('pointermove', element, beside(editor, BARE, INSIDE_PX));
		await expect.poll(() => cue()).toBe('Place Hyrule Field here');
		// Given up, the name stays where it stood.
		const { revision } = editor;
		pointer('pointercancel', element, beside(editor, BARE, INSIDE_PX));
		await expect.poll(() => editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
	});

	it('takes a click on an area’s tag as a click: it selects the name, and moves nothing', async () => {
		const { editor, id } = await named('Hyrule Field');
		editor.select(undefined);
		const { revision } = editor;
		const element = tag('Hyrule Field').element();
		pointer('pointerdown', element, tagAt('Hyrule Field'));
		pointer('pointerup', element, tagAt('Hyrule Field'));
		expect(editor.selectedId).toBe(id);
		expect(editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
	});

	it('leaves the tags to the brush while areas are painted: they are not for clicking', async () => {
		const editor = await painting();
		strokeRound(editor, BARE);
		await expect.element(field(FIELD)).toHaveFocus();
		await userEvent.keyboard('Hyrule Field{Enter}');
		await derived(editor);
		await expect.element(tag('Hyrule Field')).toBeInTheDocument();
		const style = () => getComputedStyle(tag('Hyrule Field').element());
		expect(style().pointerEvents).toBe('none');
		editor.tool = 'select';
		await expect.poll(() => style().pointerEvents).toBe('auto');
	});

	it('has no accessibility violations while an area waits for its name, and with it named', async () => {
		const editor = await painting();
		strokeRound(editor, BARE);
		await expect.element(field(FIELD)).toHaveFocus();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await userEvent.keyboard('Hyrule Field{Enter}');
		await derived(editor);
		await expect.element(tag('Hyrule Field')).toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

/** The same land with its forest named Greywood, seen in the stage where the world is only viewed. */
async function viewed(center: Point = BARE): Promise<{ editor: Editor; forest: string }> {
	const editor = await shown(center);
	await editor.clickAt(editor.pageOf(WEST));
	editor.commitName('Greywood');
	await derived(editor);
	const forest = editor.selectedId ?? '';
	editor.select(undefined);
	editor.stage = 'view';
	return { editor, forest };
}

describe('map canvas, where the world is only viewed', () => {
	it('says the name of what the pointer is over, and nothing over what has none', async () => {
		const { editor } = await viewed(WEST);
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Greywood, forest');
		// The land the forest stands on has no name: a click there would do nothing, and nothing is said.
		const bare = editor.pageOf(BARE);
		editor.view = { ...editor.view, centerX: bare.x, centerY: bare.y };
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => editor.pointed?.found).toEqual([]);
		expect(cue()).toBeUndefined();
	});

	it('selects what is named on Enter, and neither names, renames nor removes', async () => {
		const { editor, forest } = await viewed(WEST);
		focusCanvas();
		// With no pointer on the map yet, Enter has nothing to select and types no name.
		await userEvent.keyboard('{Enter}');
		expect(editor.naming).toBeUndefined();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.poll(() => editor.selectedId).toBe(forest);
		await userEvent.keyboard('{F2}');
		await expect.element(field('Name of this forest')).not.toBeInTheDocument();
		await userEvent.keyboard('{Delete}');
		expect(editor.entity(forest)?.name).toBe('Greywood');
		await expect.element(tag('Greywood')).toBeInTheDocument();
	});

	it('selects a name by a click on its tag, and types no other for it on a second', async () => {
		const { editor, forest } = await viewed(WEST);
		expect(getComputedStyle(tag('Greywood').element()).pointerEvents).toBe('auto');
		await tag('Greywood').click();
		expect(editor.selectedId).toBe(forest);
		await tag('Greywood').dblClick();
		expect(editor.naming).toBeUndefined();
		await expect.element(field('Name of this forest')).not.toBeInTheDocument();
	});

	it('tells assistive technology what the keys do there, and nothing of the keys that change a name', async () => {
		const { editor } = await viewed();
		const hint = () =>
			(
				document.getElementById(canvas().element().getAttribute('aria-describedby') ?? '')
					?.textContent ?? ''
			).replace(/\s+/g, ' ');
		expect(hint()).toMatch(/Enter selects what is named/);
		expect(hint()).not.toMatch(/F2|Delete|renames|removes/);
		editor.stage = 'places';
		await expect
			.poll(() => hint())
			.toMatch(/F2 renames the selected name and Delete removes what is selected/);
	});

	it('has no accessibility violations, with a name selected', async () => {
		const { editor, forest } = await viewed(WEST);
		editor.select(forest);
		await expect.element(tag('Greywood')).toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
