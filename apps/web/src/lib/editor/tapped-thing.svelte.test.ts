// The card a tap shows where a world can only be viewed, zooming in by a double click or a double
// tap there, and what a flag on the map means to a finger and to a mouse.
import '../../routes/layout.css';
import { type Flag, paintPolity, placePoint, writeDetails } from '@map/doc';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { DOUBLE_CLICK_MS, HOME_MAGNIFICATION, ZOOM_STEP } from './config';
import { Editor } from './editor.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 900_000;
const REALM = 'e_westmark';
const MIDDLE = { x: 0, y: 0 };
const SEA = { x: 2_500_000, y: 0 };
const TOWN = { x: 0, y: -500_000 };
const TWO_BARS: Flag = { layout: 'per-fess', second: 'white', third: 'black' };
/** Zoomed out until the map shows its realms alone. */
const OVERVIEW = 1;
/** Close enough that the land runs past every edge of the canvas. */
const CLOSE = 14;

const square = (half: number) =>
	Float64Array.of(-half, -half, half, -half, half, half, -half, half);

/** A land held whole by the realm of Westmark, looked at in the View stage. */
async function viewed({ written = false } = {}): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square(LAND_HALF_M)], CORRIDOR_M);
	paintPolity(editor.world.session, {
		entityId: REALM,
		classId: 'realm',
		name: 'Westmark',
		color: 1,
		strokes: [{ id: 'op_w', shape: [square(LAND_HALF_M)] }],
		now: 1,
	});
	if (written) {
		writeDetails(editor.world.session, {
			id: REALM,
			fields: { government: { text: 'Elected council' } },
		});
	}
	editor.stage = 'view';
	editor.outlineOpen = false;
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
	render(EditorPart, { component: CanvasPart, editor });
	await expect.element(canvas()).toBeVisible();
	await expect.poll(() => editor.viewport.widthPx).toBeGreaterThan(1);
	editor.view = { centerX: 0, centerY: 0, magnification: HOME_MAGNIFICATION };
	return editor;
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const card = (name = 'Westmark') => page.getByRole('region', { name: `About ${name}` });

/** Puts a town on the map. */
async function settle(editor: Editor, name: string, at: Point): Promise<void> {
	const id = name.toLowerCase();
	placePoint(editor.world.session, {
		entityId: `e_${id}`,
		featureId: `f_${id}`,
		kind: 'settlement',
		classId: 'town',
		name,
		at,
	});
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
}

/** Presses and lifts on a point of the ground, as a finger or the mouse does. */
function press(editor: Editor, ground: Point, pointerType: 'touch' | 'mouse', by: Point = MIDDLE) {
	const host = canvas().element() as HTMLElement;
	const box = host.getBoundingClientRect();
	const at = editor.screenOf(ground);
	const init = {
		pointerId: 1,
		pointerType,
		isPrimary: true,
		bubbles: true,
		button: 0,
		clientX: box.x + at.x + by.x,
		clientY: box.y + at.y + by.y,
	};
	host.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
	host.dispatchEvent(new PointerEvent('pointerup', init));
	return init;
}

beforeEach(() => {
	// The browser knows no finger with this id, so it cannot be captured.
	const capture = HTMLElement.prototype.setPointerCapture;
	HTMLElement.prototype.setPointerCapture = () => {};
	onTestFinished(() => {
		HTMLElement.prototype.setPointerCapture = capture;
	});
});

describe('a tap where a world can only be viewed', () => {
	it('says what was tapped, with its facts and a way to its Details, and passes axe', async () => {
		const editor = await viewed({ written: true });
		press(editor, MIDDLE, 'touch');
		await expect.element(card()).toBeVisible();
		await expect
			.element(card())
			.toHaveTextContent('Westmark realm Details Government Elected council');
		expect((await axe.run(document.body)).violations).toEqual([]);
		await card().getByRole('button', { name: 'Details' }).click();
		expect(editor.detailsId).toBe(REALM);
	});

	it('goes back to the map when the Details it opened are closed', async () => {
		const editor = await viewed({ written: true });
		press(editor, MIDDLE, 'touch');
		await card().getByRole('button', { name: 'Details' }).click();
		await expect.element(card()).not.toBeInTheDocument();
		editor.closeDetails();
		await expect.element(card()).toBeVisible();
		expect(editor.outlineOpen).toBe(false);
	});

	it('offers no Details where nothing is written', async () => {
		const editor = await viewed();
		press(editor, MIDDLE, 'touch');
		await expect.element(card()).toBeVisible();
		await expect.element(card().getByRole('button', { name: 'Details' })).not.toBeInTheDocument();
	});

	it('closes by its button, and by a tap on open sea', async () => {
		const editor = await viewed();
		press(editor, MIDDLE, 'touch');
		await card().getByRole('button', { name: 'Close' }).click();
		await expect.element(card()).not.toBeInTheDocument();
		expect(editor.selectedId).toBeUndefined();
		// Far enough from the first not to be the second of a double tap.
		press(editor, MIDDLE, 'touch', { x: 50, y: 0 });
		await expect.element(card()).toBeVisible();
		await editor.clickAt(editor.pageOf(SEA));
		await expect.element(card()).not.toBeInTheDocument();
	});

	it('stands at the top of the map where it would cover the tap', async () => {
		const editor = await viewed();
		editor.view = { ...editor.view, magnification: CLOSE };
		const { heightPx } = editor.viewport;
		const top = () => card().element().getBoundingClientRect().top;
		for (const low of [true, false]) {
			const y = heightPx * (low ? 0.4 : -0.4);
			press(editor, MIDDLE, 'touch', { x: 0, y });
			await expect.poll(() => top() < heightPx / 2).toBe(low);
		}
	});

	// A mouse has to be on a mark or a name. A finger hides both, and lands beside them.
	it('means the mark nearest the finger, where a mouse beside it means the land', async () => {
		const editor = await viewed();
		await settle(editor, 'Holt', TOWN);
		const beside = { x: -13, y: -13 };
		press(editor, TOWN, 'mouse', beside);
		await expect.poll(() => editor.selectedId).toBe(REALM);
		press(editor, TOWN, 'touch', beside);
		await expect.element(card('Holt')).toBeVisible();
		press(editor, TOWN, 'touch', { x: -60, y: 40 });
		await expect.element(card()).toBeVisible();
	});

	it('shows no card for a click of the mouse, which has the note beside the pointer', async () => {
		const editor = await viewed({ written: true });
		press(editor, MIDDLE, 'mouse');
		await expect.poll(() => editor.selectedId).toBe(REALM);
		await expect.element(card()).not.toBeInTheDocument();
	});

	it('shows no card where the world can be edited, which has the bar over the name', async () => {
		const editor = await viewed({ written: true });
		editor.stage = 'places';
		press(editor, MIDDLE, 'touch');
		await expect.poll(() => editor.selectedId).toBe(REALM);
		await expect.element(card()).not.toBeInTheDocument();
	});
});

describe('zooming in where a world can only be viewed', () => {
	const zoomed = (editor: Editor) => editor.view.magnification / HOME_MAGNIFICATION;
	const doubleClick = (init: MouseEventInit) =>
		canvas().element().dispatchEvent(new MouseEvent('dblclick', init));

	it('answers a double click by zooming in about the pointer', async () => {
		const editor = await viewed();
		const at = { x: 300_000, y: 200_000 };
		const before = editor.screenOf(at);
		const init = press(editor, at, 'mouse');
		press(editor, at, 'mouse');
		doubleClick(init);
		expect(zoomed(editor)).toBeCloseTo(ZOOM_STEP);
		expect(editor.screenOf(at).x).toBeCloseTo(before.x, 0);
		expect(editor.screenOf(at).y).toBeCloseTo(before.y, 0);
	});

	// Regression: a double click quicker than the engine selected nothing, and Escape then closed the Outline.
	it('leaves selected what the double click is on, and not what lies under it, however quick it is', async () => {
		const editor = await viewed();
		await settle(editor, 'Holt', TOWN);
		for (const pauseMs of [0, 100]) {
			editor.select(undefined);
			editor.view = { ...editor.view, magnification: HOME_MAGNIFICATION };
			press(editor, TOWN, 'mouse');
			await new Promise((resolve) => setTimeout(resolve, pauseMs));
			const init = press(editor, TOWN, 'mouse');
			doubleClick(init);
			await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS * 1.2));
			expect(editor.selectedId).toBe('e_holt');
		}
	});

	it('answers a double tap once, even where the browser sends a double click as well', async () => {
		const editor = await viewed();
		press(editor, MIDDLE, 'touch');
		const init = press(editor, MIDDLE, 'touch', { x: 12, y: -8 });
		doubleClick(init);
		expect(zoomed(editor)).toBeCloseTo(ZOOM_STEP);
	});

	it('takes two taps far apart, or a third tap, as taps of their own', async () => {
		const editor = await viewed();
		press(editor, MIDDLE, 'touch');
		press(editor, MIDDLE, 'touch', { x: 80, y: 0 });
		expect(zoomed(editor)).toBe(1);
		press(editor, MIDDLE, 'touch', { x: 80, y: 0 });
		expect(zoomed(editor)).toBeCloseTo(ZOOM_STEP);
		press(editor, MIDDLE, 'touch', { x: 80, y: 0 });
		expect(zoomed(editor)).toBeCloseTo(ZOOM_STEP);
	});

	it('leaves a double click to renaming where the world can be edited', async () => {
		const editor = await viewed();
		editor.stage = 'places';
		const init = press(editor, MIDDLE, 'mouse');
		doubleClick(init);
		expect(zoomed(editor)).toBe(1);
	});
});

// Regression: a flag gave way to whatever lay hidden under it.
describe('a flag on the map', () => {
	/** The flag of Westmark over a town, and where its middle is on the ground. */
	async function flagged() {
		const editor = await viewed();
		writeDetails(editor.world.session, { id: REALM, flag: TWO_BARS });
		editor.view = { ...editor.view, magnification: OVERVIEW };
		await expect.poll(() => editor.overviewFlags).toHaveLength(1);
		const [flag] = editor.overviewFlags;
		if (!flag) throw new Error('no flag is shown');
		const { minX, minY, maxX, maxY } = flag.box;
		const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
		const ground = editor.groundPoint(middle);
		await settle(editor, 'Holt', ground);
		return { editor, middle, ground };
	}
	const pointedAt = (editor: Editor) => editor.pointed?.found.map(({ entityId }) => entityId);

	it('means its realm to a finger', async () => {
		const { editor, ground } = await flagged();
		press(editor, ground, 'touch');
		await expect.element(card()).toBeVisible();
		expect(editor.selectedId).toBe(REALM);
	});

	it('means its realm however often it is clicked', async () => {
		const { editor, ground } = await flagged();
		for (let click = 0; click < 2; click++) {
			press(editor, ground, 'mouse');
			await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS * 1.2));
			expect(editor.selectedId).toBe(REALM);
		}
	});

	it('means its realm to the pointer it comes under as the map is zoomed out, and to the Details key', async () => {
		const { editor, middle } = await flagged();
		const at = editor.onCanvas(middle);
		editor.zoomBy(HOME_MAGNIFICATION / OVERVIEW, at);
		const { left, top } = canvas().element().getBoundingClientRect();
		const init = { bubbles: true, clientX: left + at.x, clientY: top + at.y };
		canvas().element().dispatchEvent(new PointerEvent('pointermove', init));
		await expect.poll(() => pointedAt(editor)?.[0]).toBe('e_holt');
		editor.zoomBy(OVERVIEW / HOME_MAGNIFICATION, at);
		await expect.poll(() => pointedAt(editor)).toEqual([REALM]);
		editor.toggleDetails();
		expect(editor.detailsId).toBe(REALM);
	});

	it('takes along nothing under it when it is dragged', async () => {
		const { editor, middle } = await flagged();
		editor.stage = 'places';
		expect(editor.markAt(middle, false)).toBeUndefined();
		editor.zoomBy(HOME_MAGNIFICATION / OVERVIEW, editor.onCanvas(middle));
		expect(editor.markAt(middle, false)?.provenance).toEqual(['e_holt']);
	});
});
