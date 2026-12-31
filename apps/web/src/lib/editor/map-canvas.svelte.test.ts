// The app's own styles: where the pointer sits, and what takes a click, is CSS.
import '../../routes/layout.css';
import { createSession, placePoint } from '@map/doc';
import { MapRenderer } from '@map/render-pixi';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import EmbeddedCanvasPart from '../testing/embedded-canvas-part.svelte';
import { labelAnchor, labelOf, onGlyph } from '../testing/labels';
import { BRISK_PX, swipe } from '../testing/swipe';
import { immediateEngine, testWorld } from '../testing/test-world';
import { shownScheme } from '../theme/scheme';
import { previewColors } from '../worlds/preview';
import { KEY_POINTER_LEAP_PX, KEY_POINTER_STEP_PX } from './config';
import { Editor } from './editor.svelte';
import type { Engine } from './engine-client';
import MapCanvas from './map-canvas.svelte';
import { centeredView, type Point, screenToWorld, worldToScreen } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const BARE = { x: 150_000, y: 0 };
/** Close enough that the forest is many steps of the keyboard's pointer across. */
const MAGNIFICATION = 16;
/** Long enough for an answer the engine was slow to give to have come and done what it would. */
const LATE_ANSWER_MS = 100;
/** Room for a name's field on either side of a mark, and for a page's cards. */
const WIDE = { widthPx: 900, heightPx: 600 };
/** A mark this near the side has no room beside it for the field its name is typed in. */
const NEAR_SIDE_PX = 40;
/** A field set over a label stands this near the label's middle, as pixels round. */
const FIELD_WITHIN_PX = 1;
/** Which letter of an eight-letter name stands nearest its middle, counted from none. */
const MIDDLE_LETTER = 4;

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
async function shown(center: Point = BARE, engine: Engine = immediateEngine): Promise<Editor> {
	const editor = new Editor(testWorld(), engine);
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	// Painted exactly, with no corridor for its edge to move in: the forest is just large enough
	// to hold the name the tests give it.
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], 0);
	editor.stage = 'places';
	await derived(editor);
	const page = editor.pageOf(center);
	editor.view = { centerX: page.x, centerY: page.y, magnification: MAGNIFICATION };
	render(EditorPart, { component: CanvasPart, editor });
	return editor;
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const field = (name: string) => page.getByRole('textbox', { name, exact: true });
/** The cue's first line: what is pointed at, before its description, its facts and the Details key. */
const cue = () => document.querySelector('[data-slot="point-cue"] > div')?.textContent?.trim();
const keyPointer = () => document.querySelector<HTMLElement>('[data-slot="key-pointer"]');
const focusCanvas = () => (canvas().element() as HTMLElement).focus();

async function nameByKeyboard(text: string, noun = 'land'): Promise<void> {
	focusCanvas();
	await userEvent.keyboard('{ArrowRight}{Enter}');
	await expect.element(field(`Name this ${noun}`)).toHaveFocus();
	await userEvent.keyboard(`${text}{Enter}`);
}

// Regression: where the renderer could not start (no WebGL 2), the canvas stayed the color of the
// sea, every tool still answering, and nothing said why no map came.
it('says the map cannot be drawn in a browser whose renderer will not start', async () => {
	const start = vi.spyOn(MapRenderer, 'create').mockRejectedValue(new Error('WebGL 2 unavailable'));
	const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
	onTestFinished(() => {
		start.mockRestore();
		quiet.mockRestore();
	});
	render(EditorPart, { component: CanvasPart, editor: new Editor(testWorld(), immediateEngine) });
	await expect.element(page.getByText('This browser cannot draw the map.')).toBeVisible();
	expect((await axe.run(document.body)).violations).toEqual([]);
});
describe('map canvas, before the map is drawn', () => {
	// Regression: until the renderer's first frame the page's own color showed, then the map.
	it('stands on the world’s open sea once its style is known, so the page never shows through', async () => {
		const editor = await shown();
		const style = editor.sceneStyle;
		const [red, green, blue] = previewColors(style, shownScheme())[style.terrain.water.deep];
		const host = canvas().element() as HTMLElement;
		expect(getComputedStyle(host).backgroundColor).toBe(`rgb(${red}, ${green}, ${blue})`);
	});
});

/** What TypeScript knows of a wheel event, and what browsers send besides. */
type WheelInit = WheelEventInit & { wheelDeltaY?: number; momentum?: boolean };

function wheel(init: WheelInit): WheelEvent {
	const sent: WheelInit = { deltaY: 100, bubbles: true, cancelable: true, ...init };
	const event = new WheelEvent('wheel', sent);
	(canvas().element() as HTMLElement).dispatchEvent(event);
	return event;
}

describe('map canvas, on an editor that is kept', () => {
	const visibility = () => {
		const drawn = (canvas().element() as HTMLElement).querySelector('canvas');
		return drawn && getComputedStyle(drawn).visibility;
	};

	// Regression: the landing page keeps its editor. On a second visit its canvas waited for typefaces
	// the editor had read on the first, and the page said "Opening the editor" for good.
	it('shows the map again on a second visit', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const first = await render(EditorPart, { component: CanvasPart, editor });
		await expect.poll(visibility).toBe('visible');
		await first.unmount();
		render(EditorPart, { component: CanvasPart, editor });
		await expect.poll(visibility).toBe('visible');
	});
});

describe('map canvas, under the wheel', () => {
	const NEAR = 4;
	/** A world seen from near, with room to come closer and to go farther away. */
	const seenNear = async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		render(EditorPart, { component: CanvasPart, editor });
		await expect.poll(() => editor.viewport.widthPx).toBeGreaterThan(1);
		editor.view = { ...centeredView(editor.bounds), magnification: NEAR };
		return editor;
	};

	// Regression: an event that went straight up or down by 50 pixels or more was taken for a mouse's
	// wheel, so the map leapt closer or away in the middle of a brisk swipe on a trackpad.
	it.each([
		['up', 1],
		['down', -1],
	] as const)('pans to the end of a brisk swipe %s, and never zooms', async (_, direction) => {
		const editor = await seenNear();
		const before = editor.view;
		for (const { deltaX, deltaY, coasting } of swipe({ fingersPx: BRISK_PX, direction }))
			wheel({ deltaX, deltaY, wheelDeltaY: -3 * deltaY, momentum: coasting });
		expect(editor.view.magnification).toBe(NEAR);
		expect(Math.sign(editor.view.centerY - before.centerY)).toBe(direction);
	});

	// Regression: Chrome and Safari give a mouse's wheel on a Mac fractions of a pixel, which panned.
	it('zooms at a notch of a mouse’s wheel on a Mac', async () => {
		const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
		onTestFinished(() => platform.mockRestore());
		const editor = await seenNear();
		wheel({ deltaY: -4.000244140625, wheelDeltaY: 120 });
		expect(editor.view.magnification).toBeGreaterThan(NEAR);
	});

	// Regression: a swipe's last events say that a key is held once it is, as for an undo.
	it.each([
		['Command', 'Meta', { metaKey: true }],
		['Ctrl', 'Control', { ctrlKey: true }],
	])('goes on panning when %s is pressed while the map coasts', async (_, key, held) => {
		const editor = await seenNear();
		let pressed = false;
		for (const { deltaX, deltaY, coasting } of swipe({ fingersPx: BRISK_PX })) {
			if (coasting && !pressed) window.dispatchEvent(new KeyboardEvent('keydown', { key }));
			pressed = coasting;
			const sent = { deltaX, deltaY, wheelDeltaY: -3 * deltaY, momentum: coasting };
			wheel(coasting ? { ...sent, ...held } : sent);
		}
		window.dispatchEvent(new KeyboardEvent('keyup', { key }));
		expect(editor.view.magnification).toBe(NEAR);
	});

	it('takes the wheel for the device chosen', async () => {
		const editor = await seenNear();
		editor.inputDevice = 'trackpad';
		wheel({ deltaY: 120, wheelDeltaY: -120 });
		expect(editor.view.magnification).toBe(NEAR);
		editor.inputDevice = 'mouse';
		wheel({ deltaY: 7, wheelDeltaY: -21 });
		expect(editor.view.magnification).toBeLessThan(NEAR);
	});

	/** Safari's own event of a pinch, which no other browser has. */
	const gesture = (type: string, scale: number) => {
		const { left, top, width, height } = (
			canvas().element() as HTMLElement
		).getBoundingClientRect();
		const event = new Event(type, { bubbles: true, cancelable: true });
		Object.assign(event, { scale, clientX: left + width / 2, clientY: top + height / 2 });
		(canvas().element() as HTMLElement).dispatchEvent(event);
		return event;
	};

	// Regression: Safari magnified the whole page, for the editor heard of no pinch there.
	it('zooms the map by a pinch in Safari, and not the page', async () => {
		vi.stubGlobal('GestureEvent', Event);
		onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const editor = await seenNear();
		expect(gesture('gesturestart', 1).defaultPrevented).toBe(true);
		expect(gesture('gesturechange', 1.5).defaultPrevented).toBe(true);
		const closer = editor.view.magnification;
		expect(closer).toBeGreaterThan(NEAR);
		gesture('gesturechange', 1);
		expect(editor.view.magnification).toBeCloseTo(NEAR);
		gesture('gestureend', 1);
		// The next pinch begins where this one left the map.
		gesture('gesturestart', 1);
		gesture('gesturechange', 1.5);
		expect(editor.view.magnification).toBeCloseTo(closer);
	});
});

describe('map canvas, set in a page', () => {
	const embeddedIn = async (stage: Editor['stage'], embedded = true) => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.stage = stage;
		editor.fitWorld();
		render(EditorPart, { component: embedded ? EmbeddedCanvasPart : CanvasPart, editor });
		await expect.poll(() => editor.viewport.widthPx).toBeGreaterThan(1);
		return editor;
	};

	it('leaves the wheel to the page, and zooms only with Ctrl or Command, as a pinch does', async () => {
		const editor = await embeddedIn('terrain');
		const before = editor.view;
		expect(wheel({}).defaultPrevented).toBe(false);
		expect(editor.view).toEqual(before);
		expect(wheel({ ctrlKey: true, deltaY: -100 }).defaultPrevented).toBe(true);
		expect(editor.view.magnification).toBeGreaterThan(before.magnification);
	});

	it('leaves the page to coast on when Command is pressed as it scrolls', async () => {
		const editor = await embeddedIn('terrain');
		const before = editor.view;
		for (const { deltaY, coasting } of swipe({ fingersPx: BRISK_PX }))
			expect(wheel({ deltaY, momentum: coasting, metaKey: coasting }).defaultPrevented).toBe(false);
		expect(editor.view).toEqual(before);
	});

	it('offers no grips to resize the world, where the editor’s own canvas does', async () => {
		const grip = page.getByRole('slider', { name: 'West edge' });
		const editor = await embeddedIn('terrain', false);
		await derived(editor);
		await expect.element(grip).toBeInTheDocument();
		document.body.replaceChildren();
		await derived(await embeddedIn('terrain'));
		expect(grip.elements()).toHaveLength(0);
	});

	// Regression: a page with no Details told their key under every name pointed at.
	it.each([
		['tells the key of Details in the editor', false],
		['tells no key of Details, which a page does not have', true],
	])('%s', async (_, embedded) => {
		const editor = await embeddedIn('places', embedded);
		editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
		placePoint(editor.world.session, {
			entityId: 'e_holt',
			featureId: 'f_holt',
			kind: 'settlement',
			classId: 'village',
			name: 'Holt',
			at: { x: 0, y: 0 },
		});
		editor.tool = 'point';
		await derived(editor);
		const middle = editor.pageOf({ x: 0, y: 0 });
		editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{ArrowLeft}');
		await expect.poll(() => cue()).toBe('Holt, village');
		const details = document.querySelector('[data-slot="point-cue-details"]');
		expect(details === null).toBe(embedded);
	});

	// Regression: near the map's right side the field ran under the page's own cards, or out of view.
	it.each([
		['the side of the map', 0],
		['a page’s cards there', 220],
	])('types a new name on a mark’s other side, clear of %s', async (_, takenPx) => {
		const { innerWidth, innerHeight } = window;
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		onTestFinished(() => page.viewport(innerWidth, innerHeight));
		const editor = new Editor(testWorld(), immediateEngine);
		editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
		editor.tool = 'point';
		render(MapCanvas, { editor, spaceHeld: false, embedded: true, takenPx });
		await expect.poll(() => editor.viewport.widthPx).toBeGreaterThan(1);
		await derived(editor);
		const middle = editor.pageOf({ x: 0, y: 0 });
		editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
		const { widthPx, heightPx } = editor.viewport;
		const put = { x: widthPx - takenPx - NEAR_SIDE_PX, y: heightPx / 2 };
		await editor.putPointAt(screenToWorld(put, editor.view, editor.bounds, editor.viewport), true);
		await expect.element(field('Name this village')).toHaveFocus();
		const host = canvas().element().getBoundingClientRect();
		const box = () => field('Name this village').element().getBoundingClientRect();
		await expect.poll(() => box().right - host.left).toBeLessThan(put.x);
		expect(box().left).toBeGreaterThanOrEqual(host.left);
	});
});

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

	// Regression: the ring that says the map has the keyboard was the focus ring's blue alone, which
	// the open sea of a world in Atlas is too, so over water it could not be told from the map.
	it('rings the map in two tones while it has the keyboard, so the ring shows on any ground', async () => {
		await shown();
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		const host = canvas().element();
		await expect.poll(() => getComputedStyle(host).outline).toMatch(/^2px solid /);
		const inner = getComputedStyle(host, '::after');
		expect(inner.borderTopWidth).toBe('2px');
		expect(inner.borderTopColor).not.toBe(getComputedStyle(host).outlineColor);
	});

	// Regression: a blue ring stood round the whole map from the moment a name was typed, though the
	// mouse had begun the name and went on being used.
	it('shows no ring after a name the mouse began, until a key moves the map’s pointer', async () => {
		const editor = await shown();
		const host = canvas().element();
		const ring = () => getComputedStyle(host).outlineStyle;
		const on = editor.screenOf(BARE);
		pointer('pointerdown', host, on);
		pointer('pointerup', host, on);
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Aldmark{Enter}');
		await expect.element(canvas()).toHaveFocus();
		expect(ring()).toBe('none');
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(ring).toBe('solid');
		pointer('pointermove', host, on);
		await expect.poll(ring).toBe('none');
		await expect.element(canvas()).toHaveFocus();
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

	it('names what the pointer is over on Enter, and sets the name on the map across the land', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
		const id = editor.entities[0]?.id ?? '';
		await expect.poll(() => labelOf(editor, id)?.text.toLowerCase()).toBe('aldmark');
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
		// Its label makes way for the field while the name is typed.
		const id = editor.entities[0]?.id ?? '';
		expect(editor.hiddenLabels.has(id)).toBe(true);
		await userEvent.keyboard('Eldmark{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Eldmark']);
		await expect.poll(() => labelOf(editor, id)?.text.toLowerCase()).toBe('eldmark');
		expect(editor.hiddenLabels.has(id)).toBe(false);
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{Delete}');
		expect(editor.entities).toEqual([]);
		await derived(editor);
		expect(labelOf(editor, id)).toBeUndefined();
	});

	// Regression: any change to the world, such as another person's edit, put the old name back in the
	// field and took what was typed.
	it('keeps what is typed over a name while the world changes under it', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{F2}');
		const renaming = field('Name of this land');
		await expect.element(renaming).toHaveFocus();
		await userEvent.keyboard('Eld');
		const other = createSession(editor.world.doc, 'someone_else');
		placePoint(other, {
			entityId: 'e_holt',
			featureId: 'f_holt',
			kind: 'settlement',
			classId: 'village',
			name: 'Holt',
			at: WEST,
		});
		await derived(editor);
		await expect.element(renaming).toHaveValue('Eld');
		await userEvent.keyboard('mark{Enter}');
		await expect
			.poll(() => editor.entities.map(({ name }) => name).toSorted())
			.toEqual(['Eldmark', 'Holt']);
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

	it('selects a name by a click on its label, and types another for it on a double click', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		const id = editor.entities[0]?.id ?? '';
		await expect.poll(() => labelOf(editor, id)).toBeDefined();
		editor.select(undefined);
		const on = onGlyph(editor, id);
		const host = canvas().element();
		pointer('pointerdown', host, on);
		pointer('pointerup', host, on);
		await expect.poll(() => editor.selectedId).toBe(id);
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name of this land')).toHaveFocus();
		// The name is typed where it was read: the field stands over the middle of its label.
		const label = labelOf(editor, id);
		if (!label) throw new Error('Aldmark has no label');
		const liftPerM = editor.scene?.terrain.liftPerM ?? 0;
		const read = worldToScreen(
			{
				x: label.x + (label.bounds.minX + label.bounds.maxX) / 2,
				y: label.y - label.heightM * liftPerM + (label.bounds.minY + label.bounds.maxY) / 2,
			},
			editor.view,
			editor.bounds,
			editor.viewport,
		);
		const typed = document.querySelector('[data-name-field]')?.getBoundingClientRect();
		expect(
			Math.abs((typed?.left ?? 0) + (typed?.width ?? 0) / 2 - left - read.x),
		).toBeLessThanOrEqual(FIELD_WITHIN_PX);
		expect(
			Math.abs((typed?.top ?? 0) + (typed?.height ?? 0) / 2 - top - read.y),
		).toBeLessThanOrEqual(FIELD_WITHIN_PX);
	});

	it('renames by a double click on a name, and keeps the field though its clicks are answered after it', async () => {
		let answer = () => {};
		let slow = false;
		let asked = Promise.resolve();
		const engine: Engine = {
			...immediateEngine,
			pick: async (...args) => {
				if (slow) await asked;
				return immediateEngine.pick(...args);
			},
		};
		const editor = await shown(BARE, engine);
		await nameByKeyboard('Aldmark');
		const id = editor.entities[0]?.id ?? '';
		await expect.poll(() => labelOf(editor, id)).toBeDefined();
		editor.select(undefined);
		const host = canvas().element();
		const on = onGlyph(editor, id);
		// The engine is slow to say what the clicks were on: the double click comes first.
		slow = true;
		asked = new Promise((resolve) => {
			answer = resolve;
		});
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name of this land')).toHaveFocus();
		slow = false;
		answer();
		await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS));
		await expect.element(field('Name of this land')).toHaveFocus();
		expect(editor.selectedId).toBe(id);
	});

	it('renames a named thing by a double click on it, where its name is too small to draw', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		const id = editor.entities[0]?.id ?? '';
		editor.select(undefined);
		editor.view = { ...editor.view, magnification: 1 };
		const on = editor.screenOf(BARE);
		expect(editor.labelAt(editor.pageOf(BARE))).toBeUndefined();
		const host = canvas().element();
		await expect
			.poll(() => editor.viewport)
			.toEqual({
				widthPx: host.getBoundingClientRect().width,
				heightPx: host.getBoundingClientRect().height,
			});
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name of this land')).toHaveFocus();
		expect(editor.selectedId).toBe(id);
	});

	it('renames the uppermost named thing under a double click, though its second click goes to what lies under', async () => {
		const editor = await shown(WEST);
		await editor.clickAt(editor.pageOf(WEST));
		editor.commitName('Greywood');
		await derived(editor);
		const forest = editor.selectedId;
		await editor.clickAt(editor.pageOf(BARE));
		editor.commitName('Aldmark');
		await derived(editor);
		editor.select(undefined);
		const host = canvas().element();
		await expect
			.poll(() => editor.viewport)
			.toEqual({
				widthPx: host.getBoundingClientRect().width,
				heightPx: host.getBoundingClientRect().height,
			});
		// A point of the forest clear of its name.
		const on = editor.screenOf({ x: WEST.x, y: WEST.y + FOREST_HALF_M / 2 });
		expect(
			editor.labelAt(editor.pageOf({ x: WEST.x, y: WEST.y + FOREST_HALF_M / 2 })),
		).toBeUndefined();
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name of this forest')).toHaveFocus();
		await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS));
		await expect.element(field('Name of this forest')).toHaveFocus();
		expect(editor.selectedId).toBe(forest);
	});

	// Regression: on a name's label the thing it names was found twice, by its label and as
	// what lies there, so a second click took the same thing again and never what lies under.
	it('goes to what lies under a name at a second click on its label', async () => {
		const editor = await shown(WEST);
		await editor.clickAt(editor.pageOf(WEST));
		editor.commitName('Greywood');
		await derived(editor);
		const forest = editor.selectedId ?? '';
		await editor.clickAt(editor.pageOf(BARE));
		editor.commitName('Aldmark');
		await derived(editor);
		const land = editor.selectedId;
		editor.select(undefined);
		const host = canvas().element();
		await expect
			.poll(() => editor.viewport)
			.toEqual({
				widthPx: host.getBoundingClientRect().width,
				heightPx: host.getBoundingClientRect().height,
			});
		await expect.poll(() => labelOf(editor, forest)).toBeDefined();
		// A letter in the middle of the name: the name of a small forest runs on past its ends.
		const on = screenToWorld(
			onGlyph(editor, forest, MIDDLE_LETTER),
			editor.view,
			editor.bounds,
			editor.viewport,
		);
		expect(editor.labelAt(on)?.provenance[0]).toBe(forest);
		const under = await immediateEngine.pick(editor.world.summary.id, on.x, on.y, {
			reachM: 0,
			stepM: FOREST_HALF_M,
		});
		expect(under.map(({ entityId }) => entityId)).toEqual([forest, land]);
		await editor.clickAt(on);
		expect(editor.selectedId).toBe(forest);
		await editor.clickAt(on);
		expect(editor.selectedId).toBe(land);
		// Past the last thing there, a click begins again with the name.
		await editor.clickAt(on);
		expect(editor.selectedId).toBe(forest);
	});

	// Regression: with the Settlement tool each click of a double click asked where a settlement
	// would stand there, and each answer, coming after the double click, put one to name in
	// place of the name being typed.
	it('renames by a double click on an area’s name with the Settlement tool in hand, though its clicks are answered after it', async () => {
		let answer = () => {};
		let slow = false;
		let asked = Promise.resolve();
		const engine: Engine = {
			...immediateEngine,
			stand: async (...args) => {
				if (slow) await asked;
				return immediateEngine.stand(...args);
			},
		};
		const editor = await shown(BARE, engine);
		await nameByKeyboard('Aldmark');
		const id = editor.entities[0]?.id ?? '';
		await expect.poll(() => labelOf(editor, id)).toBeDefined();
		editor.select(undefined);
		editor.tool = 'point';
		const host = canvas().element();
		const on = onGlyph(editor, id);
		slow = true;
		asked = new Promise((resolve) => {
			answer = resolve;
		});
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name of this land')).toHaveFocus();
		slow = false;
		answer();
		await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS));
		await expect.element(field('Name of this land')).toHaveFocus();
		expect(editor.naming).toEqual({ entityId: id });
		expect(editor.selectedId).toBe(id);
	});

	it('types a name for an unnamed thing on a double click, as a click does, though its clicks are answered after it', async () => {
		let answer = () => {};
		let asked = Promise.resolve();
		const engine: Engine = {
			...immediateEngine,
			pick: async (...args) => {
				await asked;
				return immediateEngine.pick(...args);
			},
		};
		const editor = await shown(WEST, engine);
		const host = canvas().element();
		await expect
			.poll(() => editor.viewport)
			.toEqual({
				widthPx: host.getBoundingClientRect().width,
				heightPx: host.getBoundingClientRect().height,
			});
		asked = new Promise((resolve) => {
			answer = resolve;
		});
		const on = editor.screenOf(WEST);
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		answer();
		await expect.element(field('Name this forest')).toHaveFocus();
	});

	it('names the unnamed thing a double click is on, not a named one under it', async () => {
		const editor = await shown(WEST);
		await editor.clickAt(editor.pageOf(BARE));
		editor.commitName('Aldmark');
		await derived(editor);
		editor.select(undefined);
		const host = canvas().element();
		await expect
			.poll(() => editor.viewport)
			.toEqual({
				widthPx: host.getBoundingClientRect().width,
				heightPx: host.getBoundingClientRect().height,
			});
		const on = editor.screenOf(WEST);
		expect(editor.labelAt(editor.pageOf(WEST))).toBeUndefined();
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', host, on);
			pointer('pointerup', host, on);
		}
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + on.x, clientY: top + on.y }),
		);
		await expect.element(field('Name this forest')).toHaveFocus();
		await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS));
		await expect.element(field('Name this forest')).toHaveFocus();
		expect(editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
	});

	it('gives the keyboard no pointer while the land is shaped: no tool of that stage points', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		editor.stage = 'terrain';
		// The keyboard has nothing to do there: no tool of that stage points, so the canvas takes no focus.
		await expect.element(canvas()).not.toHaveAttribute('tabindex');
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		expect(keyPointer()).toBeNull();
	});

	it('has no accessibility violations, with a name on the map and another being typed', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.poll(() => labelOf(editor, editor.entities[0]?.id ?? '')).toBeDefined();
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

/** Takes a name's label by its first glyph to a point of the canvas, and lets it go there. */
function dragLabel(editor: Editor, id: string, to: Point): void {
	const host = canvas().element();
	const start = onGlyph(editor, id);
	pointer('pointerdown', host, start);
	pointer('pointermove', host, { x: (start.x + to.x) / 2, y: (start.y + to.y) / 2 });
	pointer('pointermove', host, to);
	pointer('pointerup', host, to);
}

/** How far apart two points of the canvas are, in pixels. */
function apart(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('map canvas, measuring', () => {
	const STEPS = 3;

	async function measuring(): Promise<Editor> {
		const editor = await shown();
		editor.tool = 'measure';
		await expect.element(canvas()).toHaveAttribute('tabindex', '0');
		focusCanvas();
		return editor;
	}

	it('measures by the keyboard: Enter begins a line at the pointer, the arrows take its end along, and Enter ends it', async () => {
		const editor = await measuring();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		expect(editor.measuring).toBe(true);
		const from = editor.measurement?.from;
		expect(editor.measurement?.to).toEqual(from);

		await userEvent.keyboard('{ArrowRight}'.repeat(STEPS));
		const alongM = (STEPS * KEY_POINTER_STEP_PX) / editor.pixelsPerMeter;
		expect(editor.measurement?.from).toEqual(from);
		expect((editor.measurement?.to.x ?? 0) - (from?.x ?? 0)).toBeCloseTo(alongM, 0);
		expect(editor.measurement?.to.y).toBeCloseTo(from?.y ?? 0, 0);

		await userEvent.keyboard('{Enter}');
		expect(editor.measuring).toBe(false);
		await userEvent.keyboard('{ArrowRight}');
		expect((editor.measurement?.to.x ?? 0) - (from?.x ?? 0)).toBeCloseTo(alongM, 0);
	});

	it('begins another line on the next Enter, and removes nothing on Delete', async () => {
		const editor = await measuring();
		const strokes = editor.strokeCount;
		await userEvent.keyboard('{ArrowRight}{Enter}{ArrowRight}{Enter}{ArrowDown}{Enter}');
		expect(editor.measuring).toBe(true);
		expect(editor.measurement?.to).toEqual(editor.measurement?.from);
		await userEvent.keyboard('{Delete}');
		expect(editor.measuring).toBe(true);
		expect(editor.strokeCount).toBe(strokes);
	});

	it('ends the line where it is when the keyboard leaves the map or another tool is taken up', async () => {
		const editor = await measuring();
		await userEvent.keyboard('{ArrowRight}{Enter}{ArrowRight}');
		(canvas().element() as HTMLElement).blur();
		expect(editor.measuring).toBe(false);
		expect(editor.measurement?.to).not.toEqual(editor.measurement?.from);

		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		expect(editor.measuring).toBe(true);
		editor.tool = 'pan';
		expect(editor.measuring).toBe(false);
	});

	it('tells assistive technology how a line is measured by the keys, with no accessibility violations', async () => {
		await measuring();
		await expect.element(canvas()).toHaveAccessibleDescription(/Press Enter to start measuring/);
		await userEvent.keyboard('{ArrowRight}{Enter}{ArrowRight}');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

describe('map canvas, areas', () => {
	const FIELD = 'Name this area';
	/** An area's name runs through where it stands, within this on the canvas. */
	const LABEL_THROUGH_PX = 8;
	/** The loop an area is painted round, wide enough to hold its name, and points well inside and well outside it. */
	const LOOP_PX = 120;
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

	it('paints an area by a stroke, takes its name where the ground is, and sets it across the area there', async () => {
		const editor = await painting();
		strokeRound(editor, BARE, LOOP_PX);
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
		const id = editor.entities[0]?.id ?? '';
		await expect.poll(() => labelOf(editor, id)?.text.toLowerCase()).toBe('hyrule field');
		// The label runs through where the name was typed, in the middle of the loop.
		const host = canvas().element().getBoundingClientRect();
		const typed = {
			x: typedAt.left + typedAt.width / 2 - host.left,
			y: typedAt.top + typedAt.height / 2 - host.top,
		};
		expect(apart(labelAnchor(editor, id), typed)).toBeLessThan(LABEL_THROUGH_PX);
		expect(apart(labelAnchor(editor, id), editor.screenOf(BARE))).toBeLessThan(LABEL_THROUGH_PX);
		expect(editor.selectedId).toBe(id);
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

	it('says an area’s name under the pointer, and puts its name where its label is dragged on its own ground', async () => {
		const { editor, id } = await named('Hyrule Field');
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Hyrule Field, area');
		const before = editor.places.get(id);
		const { revision } = editor;
		// Off its ground there is nowhere to put it: nothing changes.
		dragLabel(editor, id, beside(editor, BARE, OUTSIDE_PX));
		await expect.poll(() => editor.selectedId).toBe(id);
		await expect.poll(() => editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
		const to = beside(editor, BARE, INSIDE_PX);
		const ground = editor.groundPoint(
			screenToWorld(to, editor.view, editor.bounds, editor.viewport),
		);
		const from = labelAnchor(editor, id);
		dragLabel(editor, id, to);
		await expect.poll(() => editor.revision).toBe(revision + 1);
		await derived(editor);
		const after = editor.places.get(id);
		expect(after?.x).toBeCloseTo(ground.x, -2);
		expect(after?.y).toBeCloseTo(ground.y, -2);
		// The label stands as near where it was let go as the area lets it: nearer than before.
		await expect.poll(() => apart(labelAnchor(editor, id), to)).toBeLessThan(apart(from, to));
		editor.undo();
		await derived(editor);
		expect(editor.places.get(id)).toEqual(before);
	});

	it('says where an area’s name can go and where it cannot, while its label is taken along', async () => {
		const { editor, id } = await named('Hyrule Field');
		const host = canvas().element();
		pointer('pointerdown', host, onGlyph(editor, id));
		pointer('pointermove', host, beside(editor, BARE, OUTSIDE_PX));
		await expect.poll(() => cue()).toBe('Outside Hyrule Field');
		await expect.poll(() => getComputedStyle(host).cursor).toBe('grabbing');
		// The name goes along at the pointer, and its label is left out until it is let go.
		const taken = () => document.querySelector('[data-slot="name-drag"]')?.textContent?.trim();
		await expect.poll(taken).toBe('Hyrule Field');
		expect(editor.hiddenLabels.has(id)).toBe(true);
		pointer('pointermove', host, beside(editor, BARE, INSIDE_PX));
		await expect.poll(() => cue()).toBe('Place Hyrule Field here');
		// Given up, the name stays where it stood.
		const { revision } = editor;
		pointer('pointercancel', host, beside(editor, BARE, INSIDE_PX));
		await expect.poll(() => editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
		expect(editor.hiddenLabels.has(id)).toBe(false);
		expect(taken()).toBeUndefined();
	});

	it('takes a click on an area’s label as a click: it selects the name, and moves nothing', async () => {
		const { editor, id } = await named('Hyrule Field');
		editor.select(undefined);
		const { revision } = editor;
		const host = canvas().element();
		pointer('pointerdown', host, onGlyph(editor, id));
		pointer('pointerup', host, onGlyph(editor, id));
		await expect.poll(() => editor.selectedId).toBe(id);
		expect(editor.placingId).toBeUndefined();
		expect(editor.revision).toBe(revision);
	});

	it('paints over names while areas are painted: a press on one begins a stroke', async () => {
		const { editor, id } = await named('Hyrule Field');
		editor.tool = 'zone';
		const { revision } = editor;
		const host = canvas().element();
		const on = onGlyph(editor, id);
		pointer('pointerdown', host, on);
		pointer('pointermove', host, { x: on.x + 40, y: on.y });
		pointer('pointerup', host, { x: on.x + 40, y: on.y });
		expect(editor.placingId).toBeUndefined();
		await expect.element(field(FIELD)).toHaveFocus();
		expect(editor.revision).toBe(revision);
	});

	it('has no accessibility violations while an area waits for its name, and with it named', async () => {
		const editor = await painting();
		strokeRound(editor, BARE, LOOP_PX);
		await expect.element(field(FIELD)).toHaveFocus();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await userEvent.keyboard('Hyrule Field{Enter}');
		await derived(editor);
		await expect.poll(() => labelOf(editor, editor.entities[0]?.id ?? '')).toBeDefined();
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
		expect(labelOf(editor, forest)?.text.toLowerCase()).toBe('greywood');
	});

	it('selects a name by a click on its label, and neither takes it along nor types another for it', async () => {
		const { editor, forest } = await viewed(WEST);
		await expect.poll(() => labelOf(editor, forest)).toBeDefined();
		const host = canvas().element();
		const { width, height } = host.getBoundingClientRect();
		await expect.poll(() => editor.viewport).toEqual({ widthPx: width, heightPx: height });
		const on = onGlyph(editor, forest);
		pointer('pointerdown', host, on);
		pointer('pointerup', host, on);
		await expect.poll(() => editor.selectedId).toBe(forest);
		// A press that travels moves the map, not the name.
		const { centerX } = editor.view;
		pointer('pointerdown', host, on);
		pointer('pointermove', host, { x: on.x + 40, y: on.y });
		pointer('pointerup', host, { x: on.x + 40, y: on.y });
		expect(editor.placingId).toBeUndefined();
		expect(editor.view.centerX).not.toBe(centerX);
		const { left, top } = host.getBoundingClientRect();
		const again = onGlyph(editor, forest);
		host.dispatchEvent(
			new MouseEvent('dblclick', {
				bubbles: true,
				clientX: left + again.x,
				clientY: top + again.y,
			}),
		);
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
		await expect.poll(() => labelOf(editor, forest)).toBeDefined();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
