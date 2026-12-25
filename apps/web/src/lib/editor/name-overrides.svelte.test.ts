// The app's own styles: the bar over a name, and what takes a click, is CSS.
import '../../routes/layout.css';
import { drawRoute, nameRoute, nameThing, paintPolity, paintZone, writeDetails } from '@map/doc';
import { LABEL_OFFSET } from '@map/engine';
import type { LabelItem, PieceItem } from '@map/scene';
import axe from 'axe-core';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { onGlyph } from '../testing/labels';
import { immediateEngine, testWorld } from '../testing/test-world';
import {
	DOUBLE_CLICK_MS,
	HOME_MAGNIFICATION,
	METERS_PER_MM,
	OVERVIEW_BELOW_MAGNIFICATION,
} from './config';
import { Editor } from './editor.svelte';
import type { Engine } from './engine-client';
import OverviewFlags from './overview-flags.svelte';
import { NAME_SCALES } from './sizes';
import { toolById } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const HOLT_AT = { x: 40_000, y: -60_000 };
const WICK_AT = { x: -160_000, y: 90_000 };
const OPEN_SEA = { x: 1_500_000, y: 0 };
/** Close enough that a mark is many pixels across. */
const MAGNIFICATION = 8;
/** A press that travels farther than a click may, in pixels, in steps. */
const DRAG_STEPS = 6;
/** A name taken off its places stands at a whole number of offset steps from its mark. */
const OFFSET_STEP_M = LABEL_OFFSET.stepMm * METERS_PER_MM;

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

/** A land with Holt on it, in Places with Select in hand, Holt in the middle of the view. */
async function world(engine: Engine = immediateEngine): Promise<{ editor: Editor; holt: string }> {
	const editor = new Editor(testWorld(), engine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'point';
	await derived(editor);
	await editor.putPointAt(editor.pageOf(HOLT_AT), true);
	editor.commitName('Holt');
	await derived(editor);
	const holt = editor.selectedId;
	if (!holt) throw new Error('Holt was not put on the map');
	editor.tool = 'select';
	const middle = editor.pageOf(HOLT_AT);
	editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
	return { editor, holt };
}

/** The middle of what a label covers, on the page. */
function middleOf(editor: Editor, label: LabelItem): Point {
	const liftPerM = editor.scene?.terrain.liftPerM ?? 0;
	return {
		x: label.x + (label.bounds.minX + label.bounds.maxX) / 2,
		y: label.y - label.heightM * liftPerM + (label.bounds.minY + label.bounds.maxY) / 2,
	};
}

/** Where a settlement's mark is drawn on the page. */
function markOf(editor: Editor, id: string): Point {
	const mark = editor.scene?.marks?.find(({ provenance }) => provenance[0] === id);
	if (!mark) throw new Error(`${id} has no mark`);
	return { x: mark.x, y: mark.y - mark.heightM * (editor.scene?.terrain.liftPerM ?? 0) };
}

/** A name's label, or an error saying it has none. */
function labelOf(editor: Editor, id: string): LabelItem {
	const label = editor.nameLabel(id);
	if (!label) throw new Error(`${id} has no name on the map`);
	return label;
}

/** The point mirroring a name's middle to the other side of its mark: where it would stand there. */
function across(editor: Editor, id: string): Point {
	const middle = middleOf(editor, labelOf(editor, id));
	const mark = markOf(editor, id);
	return { x: 2 * mark.x - middle.x, y: middle.y };
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
/** A letter of Holt's name clear of its mark, which a press near enough to it means. */
const CLEAR_OF_MARK = 3;

/** A pointer event of the mouse at a point of the canvas, in pixels from its corner. */
function pointer(type: string, at: Point, altKey = false): void {
	const host = canvas().element();
	const { left, top } = host.getBoundingClientRect();
	host.dispatchEvent(
		new PointerEvent(type, {
			pointerId: 1,
			button: 0,
			bubbles: true,
			altKey,
			clientX: left + at.x,
			clientY: top + at.y,
		}),
	);
}

/** Drags from one point of the canvas to another, in steps, as a hand does. */
function drag(from: Point, to: Point, altKey = false): void {
	pointer('pointerdown', from, altKey);
	for (let step = 1; step <= DRAG_STEPS; step++) {
		const at = {
			x: from.x + ((to.x - from.x) * step) / DRAG_STEPS,
			y: from.y + ((to.y - from.y) * step) / DRAG_STEPS,
		};
		pointer('pointermove', at, altKey);
	}
	pointer('pointerup', to, altKey);
}

/** The canvas, inside what the root layout puts round every page. */
async function onCanvas(editor: Editor): Promise<void> {
	render(EditorPart, { component: CanvasPart, editor });
	const host = canvas().element().getBoundingClientRect();
	await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
	await derived(editor);
}

describe('a name taken in hand', () => {
	it('stands in the place round its mark it is taken nearest, shown there before it is let go, as one undo step', async () => {
		const { editor, holt } = await world();
		const to = across(editor, holt);
		editor.takeName(holt);
		await editor.aimName(to);
		expect(editor.nameHold?.hold?.held).toEqual({ place: 3 });
		expect(editor.hiddenLabels.has(holt)).toBe(true);
		const [preview] = editor.previewLabels;
		const steps = editor.world.session.undo.undoStack.length;
		await editor.dropName(to);
		expect(editor.labelOf(holt)?.held).toEqual({ place: 3 });
		expect(editor.world.session.undo.undoStack).toHaveLength(steps + 1);
		await derived(editor);
		// Let go, it stands where it was shown: the very label.
		expect(editor.nameHold).toBeUndefined();
		expect(editor.hiddenLabels.has(holt)).toBe(false);
		expect(editor.nameLabel(holt)).toEqual(preview);
		editor.undo();
		await derived(editor);
		expect(editor.labelOf(holt)).toBeUndefined();
	});

	it('stands right where it is taken with Alt held, and finds its own place again when let place itself', async () => {
		const { editor, holt } = await world();
		const before = labelOf(editor, holt);
		const middle = middleOf(editor, before);
		const UP_M = 15_000;
		const to = { x: middle.x, y: middle.y - UP_M };
		editor.takeName(holt);
		await editor.dropName(to, true);
		const held = editor.labelOf(holt)?.held;
		expect(held && 'offsetMm' in held).toBe(true);
		await derived(editor);
		const now = middleOf(editor, labelOf(editor, holt));
		expect(Math.abs(now.x - to.x)).toBeLessThanOrEqual(OFFSET_STEP_M / 2);
		expect(Math.abs(now.y - to.y)).toBeLessThanOrEqual(OFFSET_STEP_M / 2);
		expect(editor.isPlacedByHand(holt)).toBe(true);
		editor.placeByItself(holt);
		await derived(editor);
		expect(editor.labelOf(holt)).toBeUndefined();
		expect(editor.nameLabel(holt)).toEqual(before);
	});

	it('is taken by dragging its label on the canvas, where dragging the mark moves the settlement', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		const from = onGlyph(editor, holt, CLEAR_OF_MARK);
		const to = editor.screenOf(across(editor, holt));
		drag(from, {
			x: to.x - (from.x - editor.screenOf(middleOf(editor, labelOf(editor, holt))).x),
			y: from.y,
		});
		await expect.poll(() => editor.labelOf(holt)?.held).toEqual({ place: 3 });
		await derived(editor);
		const before = editor.points.find(({ id }) => id === holt);
		const mark = editor.screenOf(markOf(editor, holt));
		const AWAY_PX = 80;
		drag(mark, { x: mark.x, y: mark.y + AWAY_PX }, true);
		await expect.poll(() => editor.points.find(({ id }) => id === holt)?.y).not.toBe(before?.y);
		// The name went with its settlement, still on the side it was put.
		expect(editor.labelOf(holt)?.held).toEqual({ place: 3 });
	});

	it('is put down where it was when the press is given up, changing nothing', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		const from = onGlyph(editor, holt, CLEAR_OF_MARK);
		const steps = editor.world.session.undo.undoStack.length;
		pointer('pointerdown', from);
		pointer('pointermove', { x: from.x - 40, y: from.y + 30 });
		await expect.poll(() => editor.nameHold?.id).toBe(holt);
		pointer('pointercancel', { x: from.x - 40, y: from.y + 30 });
		expect(editor.nameHold).toBeUndefined();
		expect(editor.world.session.undo.undoStack).toHaveLength(steps);
		expect(editor.labelOf(holt)).toBeUndefined();
	});

	it('asks where it would stand one point at a time while it is dragged, and shows each answer as it comes', async () => {
		let asking = 0;
		let mostAsking = 0;
		const answers: (() => void)[] = [];
		const slow: Engine = {
			...immediateEngine,
			holdName: async (id, taken) => {
				asking++;
				mostAsking = Math.max(mostAsking, asking);
				await new Promise<void>((resolve) => answers.push(resolve));
				asking--;
				return immediateEngine.holdName(id, taken);
			},
		};
		const { editor, holt } = await world(slow);
		const own = middleOf(editor, labelOf(editor, holt));
		const to = across(editor, holt);
		editor.takeName(holt);
		// The pointer moves on while the engine is still working out the first place.
		const moves = [to, { x: (to.x + own.x) / 2, y: to.y }, own].map((at) => editor.aimName(at));
		await expect.poll(() => answers.length).toBe(1);
		expect(mostAsking).toBe(1);
		answers.shift()?.();
		await expect.poll(() => editor.nameHold?.hold?.held).toEqual({ place: 3 });
		// Then only the newest point is asked about.
		await expect.poll(() => answers.length).toBe(1);
		answers.shift()?.();
		await Promise.all(moves);
		const newest = await immediateEngine.holdName(editor.world.summary.id, {
			id: holt,
			...own,
			free: false,
		});
		expect(editor.nameHold?.hold).toEqual(newest);
		expect(mostAsking).toBe(1);
	});

	it('slides a road’s name along its road, and the road stays selected', async () => {
		const { editor } = await world();
		const { session } = editor.world;
		drawRoute(session, {
			featureId: 'f_kings',
			classId: 'road',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		nameRoute(session, { featureId: 'f_kings', entityId: 'e_kings', name: 'Kings Way' });
		await derived(editor);
		const before = middleOf(editor, labelOf(editor, 'e_kings'));
		const toward = editor.pageOf(WICK_AT);
		editor.takeName('e_kings');
		expect(editor.selectedRouteId).toBe('f_kings');
		await editor.dropName({ x: (before.x + toward.x) / 2, y: (before.y + toward.y) / 2 });
		await derived(editor);
		const held = editor.labelOf('e_kings')?.held;
		expect(held && 'at' in held).toBe(true);
		const after = middleOf(editor, labelOf(editor, 'e_kings'));
		// Nearer Wick than it was.
		expect(Math.hypot(after.x - toward.x, after.y - toward.y)).toBeLessThan(
			Math.hypot(before.x - toward.x, before.y - toward.y),
		);
	});
});

describe('the names of what is selected', () => {
	it('are lit with it: a settlement’s, and a named road’s with its road', async () => {
		const { editor, holt } = await world();
		const { session } = editor.world;
		drawRoute(session, {
			featureId: 'f_kings',
			classId: 'road',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		nameRoute(session, { featureId: 'f_kings', entityId: 'e_kings', name: 'Kings Way' });
		await derived(editor);
		const lit = () => editor.chosenLabels.map(({ text }) => text);
		editor.select(holt);
		expect(lit()).toEqual(['Holt']);
		editor.selectRoute('f_kings');
		expect(new Set(lit())).toEqual(new Set(['Kings Way']));
		// Its band is told how wide the road is drawn, so it shows past it.
		expect(editor.outlines.at(-1)?.lineWidthM).toBeGreaterThan(0);
		editor.select(undefined);
		expect(lit()).toEqual([]);
	});
});

describe('the overview, seen from afar', () => {
	/** Holt in the middle of Kestria, a realm, on the land. */
	async function realmWorld(): Promise<{ editor: Editor; holt: string; kestria: string }> {
		const { editor, holt } = await world();
		editor.tool = 'polity';
		editor.select(undefined);
		const ground = [square({ x: 0, y: 0 }, LAND_HALF_M * 0.9)];
		editor.trail.draw(ground);
		editor.stroke(toolById('polity'), ground, CORRIDOR_M);
		await expect.poll(() => editor.naming && 'ground' in editor.naming).toBe(true);
		editor.commitName('Kestria');
		await derived(editor);
		const kestria = editor.selectedId ?? '';
		editor.tool = 'select';
		editor.select(undefined);
		return { editor, holt, kestria };
	}
	const zoomed = (editor: Editor, magnification: number) => {
		editor.view = { ...editor.view, magnification };
	};

	it('shows the largest areas’ names alone, and every name again up close', async () => {
		const { editor, holt, kestria } = await realmWorld();
		const shown = () => editor.shownLabels.map(({ provenance }) => provenance[0]);
		zoomed(editor, HOME_MAGNIFICATION);
		expect(shown()).toEqual(expect.arrayContaining([holt, kestria]));
		// The larger name comes first, where the overview ends.
		zoomed(editor, OVERVIEW_BELOW_MAGNIFICATION);
		expect(shown()).toEqual([kestria]);
		zoomed(editor, 1);
		expect(shown()).toEqual([kestria]);
		expect(editor.nameLabel(kestria)).toBe(editor.scene?.overview?.[0]);
		// A name it leaves out is still found where the map sets it.
		expect(editor.nameLabel(holt)?.provenance[0]).toBe(holt);
	});

	it('stands a realm’s flag over its name at one size beside it, under it where a piece is in the way, and nowhere where both are', async () => {
		const { editor, kestria } = await realmWorld();
		zoomed(editor, 1);
		await render(OverviewFlags, { editor, share: 1 });
		const flag = () => document.querySelector(`[data-overview-flag="${kestria}"] canvas`);
		expect(flag()).toBeNull();
		const flagged = { layout: 'plain', second: 'white', third: 'black' } as const;
		writeDetails(editor.world.session, { id: kestria, flag: flagged });
		await expect.poll(flag).not.toBeNull();
		const scene = editor.scene;
		const [label] = scene?.overview ?? [];
		if (!scene || !label) throw new Error('The overview has no name');
		const name = () => {
			const { x, y } = editor.labelMiddle(label);
			const halfPx = ((label.bounds.maxY - label.bounds.minY) / 2) * editor.pixelsPerMeter;
			return { x, top: y - halfPx, bottom: y + halfPx };
		};
		const boxOf = () => flag()?.getBoundingClientRect() ?? new DOMRect();
		const share = () => boxOf().height / (name().bottom - name().top);
		expect(boxOf().bottom).toBeLessThan(name().top);
		expect(Math.abs((boxOf().left + boxOf().right) / 2 - name().x)).toBeLessThan(1);
		const near = share();
		zoomed(editor, 1.5);
		await tick();
		expect(share()).toBeCloseTo(near, 1);

		/** A piece whose figure stands over the name or under it. */
		const pieceAt = (id: string, downM: number): PieceItem => ({
			id,
			provenance: [id],
			key: id,
			x: label.x,
			y: label.y + downM,
			heightM: label.heightM,
			aside: { x: 0, y: 0 },
			shape: 'pawn',
			look: 'carved',
			color: 'piece-light',
			sizeM: 100_000,
		});
		const over = pieceAt('over', label.bounds.minY - 20_000);
		const under = pieceAt('under', label.bounds.maxY + 70_000);
		editor.scene = { ...scene, pieces: [over] };
		await tick();
		expect(boxOf().top).toBeGreaterThan(name().bottom);
		editor.scene = { ...scene, pieces: [over, under] };
		await tick();
		expect(flag()).toBeNull();
	});

	// Regression: every flag was drawn again on each frame of a pan, and after every edit.
	it('draws a flag again only as it is shown at another size or changes', async () => {
		const { editor, holt, kestria } = await realmWorld();
		const flagged = { layout: 'plain', second: 'white', third: 'black' } as const;
		writeDetails(editor.world.session, { id: kestria, flag: flagged });
		await derived(editor);
		zoomed(editor, 1);
		await render(OverviewFlags, { editor, share: 1 });
		await tick();
		const drawn = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
		const made = vi.spyOn(OffscreenCanvasRenderingContext2D.prototype, 'putImageData');
		editor.view = { ...editor.view, centerX: editor.view.centerX + 50_000 };
		await tick();
		writeDetails(editor.world.session, { id: holt, name: 'Holt Major' });
		await derived(editor);
		await tick();
		expect(drawn).not.toHaveBeenCalled();
		zoomed(editor, 1.4);
		await tick();
		expect(drawn).toHaveBeenCalledTimes(1);
		expect(made).not.toHaveBeenCalled();
		writeDetails(editor.world.session, { id: kestria, flag: { ...flagged, layout: 'cross' } });
		await derived(editor);
		await tick();
		expect(made).toHaveBeenCalledTimes(1);
		drawn.mockRestore();
		made.mockRestore();
	});

	// Regression: a flag stood aside from a name whose letters reach farther to one side of its anchor.
	it('centers a flag on its name, wherever the name is anchored', async () => {
		const { editor, kestria } = await realmWorld();
		writeDetails(editor.world.session, {
			id: kestria,
			flag: { layout: 'plain', second: 'white', third: 'black' },
		});
		await derived(editor);
		const { scene } = editor;
		const [label] = scene?.overview ?? [];
		if (!scene || !label) throw new Error('The overview has no name');
		const { minX, maxX } = label.bounds;
		const lopsided = { ...label, bounds: { ...label.bounds, minX: minX - 80_000 } };
		editor.scene = { ...scene, overview: [lopsided] };
		const [flag] = editor.overviewFlags;
		if (!flag) throw new Error('The realm has no flag');
		const middle = label.x + (minX - 80_000 + maxX) / 2;
		expect((flag.box.minX + flag.box.maxX) / 2).toBeCloseTo(middle);
	});

	// Regression: from afar a selected realm's bar lay over its flag, and its flag went where its name was drawn larger.
	it('keeps the flag of a realm that is selected, with its bar clear of it, and hides it as the name is typed', async () => {
		const { editor, kestria } = await realmWorld();
		const flagged = { layout: 'plain', second: 'white', third: 'black' } as const;
		writeDetails(editor.world.session, { id: kestria, flag: flagged });
		await derived(editor);
		const realm = editor.entity(kestria);
		if (!realm) throw new Error('No realm');
		for (const magnification of [1.5, 1, 0.4]) {
			zoomed(editor, magnification);
			editor.select(kestria);
			const [flag] = editor.overviewFlags;
			expect(flag?.id, `at ${magnification}`).toBe(kestria);
			expect(editor.nameBarAt(realm).top).toBeLessThanOrEqual(
				editor.onCanvas({ x: 0, y: flag?.box.minY ?? 0 }).y,
			);
		}
		editor.rename(kestria);
		expect(editor.overviewFlags).toEqual([]);
	});

	// Regression: zoomed out, a world with no large area named lost every name and showed none instead.
	it('leaves a world with no large area named the names it has', async () => {
		const { editor, holt } = await world();
		zoomed(editor, 1);
		expect(editor.scene?.overview).toBeUndefined();
		expect(editor.shownLabels.map(({ provenance }) => provenance[0])).toEqual([holt]);
	});

	it('selects a name by a click on it there, and does not take it along when dragged', async () => {
		const { editor, kestria } = await realmWorld();
		await onCanvas(editor);
		zoomed(editor, 1);
		await derived(editor);
		const on = onGlyph(editor, kestria);
		const steps = editor.world.session.undo.undoStack.length;
		drag(on, { x: on.x + 30, y: on.y + 10 });
		await derived(editor);
		expect(editor.world.session.undo.undoStack).toHaveLength(steps);
		// The drag moved the map, and the name with it.
		const after = onGlyph(editor, kestria);
		expect(after).not.toEqual(on);
		pointer('pointerdown', after);
		pointer('pointerup', after);
		await expect.poll(() => editor.selectedId).toBe(kestria);
	});
});

const bar = () => page.getByRole('toolbar', { name: /^Name of the/ });
const control = (name: string) => bar().getByRole('button', { name, exact: true });

describe('the bar over a selected name', () => {
	it('hides a name and shows it again, sets it larger and smaller a step at a time, and lets it place itself again, from the keyboard', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		editor.select(holt);
		await expect.element(bar()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		const eyeOf = (name: string) =>
			control(name).element().querySelector('svg')?.getAttribute('class');
		const hideIcon = eyeOf('Hide name');
		control('Hide name').element().focus();
		await userEvent.keyboard('{Enter}');
		await derived(editor);
		expect(editor.nameLabel(holt)).toBeUndefined();
		// Hidden, the bar stands over where the settlement stands, and says it shows the name again.
		await expect.element(control('Show name')).toBeVisible();
		await expect.element(control('Hide name')).not.toBeInTheDocument();
		expect(eyeOf('Show name')).not.toBe(hideIcon);
		control('Show name').element().focus();
		await userEvent.keyboard('{Enter}');
		await derived(editor);
		expect(editor.nameLabel(holt)).toBeDefined();
		await expect.element(control('Hide name')).toBeVisible();
		const emBefore = labelOf(editor, holt).emM;
		control('Larger name').element().focus();
		await userEvent.keyboard('{Enter}');
		await derived(editor);
		expect(editor.nameScale(holt)).toBe(NAME_SCALES[NAME_SCALES.indexOf(1) + 1]);
		expect(labelOf(editor, holt).emM).toBeGreaterThan(emBefore);
		await expect.poll(() => bar().element().textContent).toMatch(/1\.2×/);
		control('Smaller name').element().focus();
		await userEvent.keyboard('{Enter}');
		await derived(editor);
		expect(editor.nameScale(holt)).toBe(1);
		expect(editor.labelOf(holt)).toBeUndefined();
	});

	it('takes a name back to its own size by a click on the size it is set at', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		editor.select(holt);
		const size = (times: string) => bar().getByRole('button', { name: `Reset size, ${times}` });
		await expect.element(size('1.0×')).toBeDisabled();
		editor.resizeName(holt, 1);
		editor.resizeName(holt, 1);
		await expect.element(size('1.4×')).toBeEnabled();
		await size('1.4×').click();
		expect(editor.nameScale(holt)).toBe(1);
		expect(editor.labelOf(holt)).toBeUndefined();
		await expect.element(size('1.0×')).toBeDisabled();
		// Off the bar again: a pointer left on it holds its tooltip open.
		await userEvent.unhover(size('1.0×').element() as HTMLElement);
		await expect.poll(() => document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('says why a control does nothing: a name in its default placement, or one at its smallest size', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		editor.select(holt);
		await expect.element(control('Default placement')).toBeDisabled();
		// A control that does nothing stays in reach of the keyboard and the pointer, so its tooltip can say why.
		const placement = control('Default placement').element() as HTMLElement;
		expect(placement.tabIndex).toBe(0);
		await userEvent.hover(placement);
		const tip = () => document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? '';
		// Named as every tooltip names its control, then why it does nothing.
		await expect.poll(tip).toMatch(/^\s*Default placement/);
		expect(tip()).toContain('Already default');
		await userEvent.unhover(placement);
		for (let step = NAME_SCALES.indexOf(1); step > 0; step--) editor.resizeName(holt, -1);
		await expect.element(control('Smaller name')).toBeDisabled();
		await expect.element(control('Larger name')).toBeEnabled();
	});

	// Regression: a selected settlement, name or road could be taken off the map only by the Delete
	// key, or from a row of the outline whose button shows only under the pointer.
	it('takes what it is over off the map, as one undo step: a settlement, and a road by its name', async () => {
		const { editor, holt } = await world();
		const { session } = editor.world;
		drawRoute(session, {
			featureId: 'f_kings',
			classId: 'road',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		nameRoute(session, { featureId: 'f_kings', entityId: 'e_kings', name: 'Kings Way' });
		await derived(editor);
		await onCanvas(editor);
		editor.select(holt);
		const noun = editor.nounOfEntity(
			editor.entity(holt) as NonNullable<ReturnType<Editor['entity']>>,
		);
		await control(`Remove ${noun}`).click();
		expect(editor.entity(holt)).toBeUndefined();
		editor.undo();
		expect(editor.entity(holt)).toBeDefined();
		editor.selectRoute('f_kings');
		await control('Remove road').click();
		expect(editor.routeListing('f_kings')).toBeUndefined();
	});

	// Regression: over a realm and an area the button said it removed the name, and took the whole
	// realm or area off the map.
	it('says what its button takes off the map: a realm or an area whole, and of a forest its name', async () => {
		const { editor } = await world();
		await onCanvas(editor);
		const HALF_M = LAND_HALF_M / 4;
		const { session } = editor.world;
		const strokes = [{ id: 'op_ground', shape: [square(HOLT_AT, HALF_M)] }];
		paintPolity(session, {
			entityId: 'e_kestria',
			classId: 'realm',
			name: 'Kestria',
			color: 1,
			strokes,
			now: 0,
		});
		paintZone(session, {
			entityId: 'e_moor',
			featureId: 'f_moor',
			classId: 'area',
			name: 'The Moor',
			strokes: [{ id: 'op_moor', shape: [square(WICK_AT, HALF_M)] }],
			now: 0,
		});
		editor.paint({ layer: 'cover', value: 'forest' }, [square(HOLT_AT, HALF_M)], CORRIDOR_M);
		nameThing(session, { id: 'e_wood', type: 'cover-area', seed: HOLT_AT, name: 'Greywood' });
		await derived(editor);
		for (const [id, removes] of [
			['e_kestria', 'Remove realm'],
			['e_moor', 'Remove area'],
			['e_wood', 'Remove name'],
		] as const) {
			editor.select(id);
			await expect.element(control(removes)).toBeVisible();
		}
		await control('Remove name').click();
		expect(editor.entity('e_wood')).toBeUndefined();
		editor.select('e_kestria');
		await control('Remove realm').click();
		expect(editor.polities).toEqual([]);
	});

	// Regression: a selected road with no name had no bar: naming it or taking it off was found only
	// in the outline or by a key.
	it('stands over a road with no name, to name it or take it off the map', async () => {
		const { editor } = await world();
		drawRoute(editor.world.session, {
			featureId: 'f_track',
			classId: 'road',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		await derived(editor);
		await onCanvas(editor);
		editor.selectRoute('f_track');
		const roadBar = page.getByRole('toolbar', { name: 'Road' });
		await expect.element(roadBar).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await roadBar.getByRole('button', { name: 'Name road', exact: true }).click();
		expect(editor.naming).toEqual({ route: 'f_track' });
		await expect.element(roadBar).not.toBeInTheDocument();
		editor.cancelNaming();
		editor.selectRoute('f_track');
		await roadBar.getByRole('button', { name: 'Remove road', exact: true }).click();
		expect(editor.routeListing('f_track')).toBeUndefined();
		await expect.element(roadBar).not.toBeInTheDocument();
	});

	it('offers no other class for a sea lane, which stays what it is', async () => {
		const { editor } = await world();
		drawRoute(editor.world.session, {
			featureId: 'f_lane',
			classId: 'sea-lane',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		await derived(editor);
		await onCanvas(editor);
		editor.selectRoute('f_lane');
		const bar = page.getByRole('toolbar', { name: 'Sea lane' });
		await expect.element(bar).toBeVisible();
		await expect.element(bar.getByRole('button', { name: /^Change to/ })).not.toBeInTheDocument();
		editor.changeBarType();
		expect(editor.routes.find(({ id }) => id === 'f_lane')?.classId).toBe('sea-lane');
	});

	it('changes a road into a trail and back, each as one undo step, whether or not it has a name', async () => {
		const { editor } = await world();
		const { session } = editor.world;
		drawRoute(session, {
			featureId: 'f_kings',
			classId: 'road',
			path: Float64Array.from([HOLT_AT.x, HOLT_AT.y, WICK_AT.x, WICK_AT.y]),
			corridorM: CORRIDOR_M,
		});
		await derived(editor);
		await onCanvas(editor);
		editor.selectRoute('f_kings');
		const classOf = () => editor.routes.find(({ id }) => id === 'f_kings')?.classId;
		const barOf = (name: string) => page.getByRole('toolbar', { name });
		const steps = session.undo.undoStack.length;
		await barOf('Road').getByRole('button', { name: 'Change to trail', exact: true }).click();
		expect(classOf()).toBe('trail');
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		// It stays selected, and the button now offers the way back.
		expect(editor.selectedRouteId).toBe('f_kings');
		const back = barOf('Trail').getByRole('button', { name: 'Change to road', exact: true });
		await expect.element(back).toBeVisible();
		nameRoute(session, { featureId: 'f_kings', entityId: 'e_kings', name: 'Kings Way' });
		await derived(editor);
		await control('Change to road').click();
		expect(classOf()).toBe('road');
		// Its key does the same, and nothing once the road is let go.
		editor.changeBarType();
		expect(classOf()).toBe('trail');
		editor.selectRoute(undefined);
		editor.changeBarType();
		expect(classOf()).toBe('trail');
	});

	it('is shown with Select in hand in Places alone, and not while the name is typed', async () => {
		const { editor, holt } = await world();
		await onCanvas(editor);
		editor.select(holt);
		await expect.element(bar()).toBeVisible();
		editor.tool = 'point';
		await expect.element(bar()).not.toBeInTheDocument();
		editor.tool = 'select';
		editor.select(holt);
		editor.rename(holt);
		await expect.element(bar()).not.toBeInTheDocument();
		editor.cancelNaming();
		editor.stage = 'view';
		editor.select(holt);
		await expect.element(bar()).not.toBeInTheDocument();
	});
});

describe('Escape', () => {
	it('backs out of the innermost thing first: a name in hand, then what is selected, then nothing', async () => {
		const { editor, holt } = await world();
		editor.takeName(holt);
		expect(editor.escape()).toBe(true);
		expect(editor.nameHold).toBeUndefined();
		expect(editor.selectedId).toBe(holt);
		expect(editor.escape()).toBe(true);
		expect(editor.selectedId).toBeUndefined();
		// Nothing left: the page closes the stage's panel instead.
		expect(editor.escape()).toBe(false);
	});
});

describe('letting a name place itself again', () => {
	it('stands a land’s name where its land is roomiest, as a realm’s, and says when it does already', async () => {
		const { editor } = await world();
		await onCanvas(editor);
		// Named near its coast: its name stands there.
		const NEAR_COAST = { x: LAND_HALF_M * 0.8, y: LAND_HALF_M * 0.8 };
		editor.select(undefined);
		await editor.clickAt(editor.pageOf(NEAR_COAST));
		await expect.poll(() => editor.naming && 'candidates' in editor.naming).toBe(true);
		const land =
			editor.naming && 'candidates' in editor.naming
				? editor.naming.candidates.findIndex(({ thing }) => thing.type === 'landmass')
				: -1;
		editor.chooseCandidate(land);
		editor.commitName('Aldmark');
		await derived(editor);
		const aldmark = editor.selectedId ?? '';
		await expect.element(control('Default placement')).toBeEnabled();
		await control('Default placement').click();
		await derived(editor);
		const seed = editor.entity(aldmark);
		// The middle of the square land, as near as a name stands to it by itself.
		expect(Math.hypot(seed?.x ?? 0, seed?.y ?? 0)).toBeLessThan(LAND_HALF_M / 4);
		await expect.element(control('Default placement')).toBeDisabled();
	});

	it('lets a realm’s name, put by hand on its land, stand where its land is roomiest again', async () => {
		const { editor } = await world();
		const REALM = toolById('polity');
		editor.tool = 'polity';
		editor.select(undefined);
		editor.trail.draw([square({ x: 0, y: 0 }, LAND_HALF_M / 2)]);
		editor.stroke(REALM, [square({ x: 0, y: 0 }, LAND_HALF_M / 2)], CORRIDOR_M);
		await expect.poll(() => editor.naming && 'ground' in editor.naming).toBe(true);
		editor.commitName('Kestria');
		await derived(editor);
		const kestria = editor.selectedId ?? '';
		editor.tool = 'select';
		await editor.placeAt(kestria, editor.pageOf({ x: LAND_HALF_M / 4, y: LAND_HALF_M / 4 }));
		await derived(editor);
		expect(editor.isPlacedByHand(kestria)).toBe(true);
		editor.placeByItself(kestria);
		await derived(editor);
		expect(editor.isPlacedByHand(kestria)).toBe(false);
		expect(editor.polities.find(({ id }) => id === kestria)?.stand).toBeUndefined();
	});
});

describe('how far a sea’s name reaches', () => {
	const handle = () => page.getByRole('slider', { name: 'How far the name reaches' });

	it('is set by the arrow keys on the handle at its edge, a step a key, and let reach by itself again', async () => {
		const { editor } = await world();
		const sea = editor.pageOf(OPEN_SEA);
		editor.view = { centerX: sea.x, centerY: sea.y, magnification: 1 };
		await onCanvas(editor);
		await editor.clickAt(sea);
		editor.commitName('Sea of Wends');
		await derived(editor);
		const wends = editor.selectedId;
		if (!wends) throw new Error('the sea was not named');
		await expect.element(handle()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		const before = Number(handle().element().getAttribute('aria-valuenow'));
		handle().element().focus();
		await userEvent.keyboard('{ArrowRight}');
		await derived(editor);
		await expect
			.poll(() => Number(handle().element().getAttribute('aria-valuenow')))
			.toBeGreaterThan(before);
		expect(editor.entity(wends)?.reachM).toBeDefined();
		await expect.element(bar().getByRole('button', { name: 'Default reach' })).toBeEnabled();
		editor.placeByItself(wends);
		await derived(editor);
		expect(editor.entity(wends)?.reachM).toBeUndefined();
		await expect.poll(() => Number(handle().element().getAttribute('aria-valuenow'))).toBe(before);
	});
});

describe('renaming by a double click', () => {
	const REALM = toolById('polity');
	const FOREST = { layer: 'cover', value: 'forest' } as const;
	const FOREST_AT = { x: -40_000, y: 120_000 };
	const FOREST_HALF_M = 60_000;
	const REALM_HALF_M = 300_000;
	/** Inside the forest, well clear of its name, which stands about its middle. */
	const IN_FOREST = { x: FOREST_AT.x - FOREST_HALF_M / 2, y: FOREST_AT.y + FOREST_HALF_M / 2 };

	/** A double click of the mouse at a point of the canvas: two clicks, then the double click. */
	function doubleClick(at: Point): void {
		for (let click = 0; click < 2; click++) {
			pointer('pointerdown', at);
			pointer('pointerup', at);
		}
		const host = canvas().element();
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, clientX: left + at.x, clientY: top + at.y }),
		);
	}

	/** A forest in a realm, each named, the forest selected, Select in hand. */
	async function forestInRealm(): Promise<{
		editor: Editor;
		forest: string;
		realm: string;
		holt: string;
	}> {
		const { editor, holt } = await world();
		editor.paint(FOREST, [square(FOREST_AT, FOREST_HALF_M)], CORRIDOR_M);
		editor.tool = 'polity';
		editor.select(undefined);
		editor.trail.draw([square({ x: 0, y: 0 }, REALM_HALF_M)]);
		editor.stroke(REALM, [square({ x: 0, y: 0 }, REALM_HALF_M)], CORRIDOR_M);
		await expect.poll(() => editor.naming && 'ground' in editor.naming).toBe(true);
		editor.commitName('Kestria');
		await derived(editor);
		const realm = editor.selectedId;
		editor.tool = 'select';
		editor.select(undefined);
		await editor.clickAt(editor.pageOf(FOREST_AT));
		editor.commitName('Greywood');
		await derived(editor);
		const forest = editor.selectedId;
		if (!forest || !realm || forest === realm)
			throw new Error('the forest or the realm was not named');
		const middle = editor.pageOf(FOREST_AT);
		editor.view = { centerX: middle.x, centerY: middle.y, magnification: 2 };
		return { editor, forest, realm, holt };
	}

	it('renames the forest double clicked, not the realm under it, though the forest was selected', async () => {
		const { editor, forest } = await forestInRealm();
		await onCanvas(editor);
		editor.select(forest);
		doubleClick(editor.screenOf(IN_FOREST));
		await expect
			.poll(() => editor.naming && 'entityId' in editor.naming && editor.naming.entityId)
			.toBe(forest);
		// The clicks of the double click change nothing, though they would step under the forest.
		await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS * 2));
		expect(editor.selectedId).toBe(forest);
		expect(editor.naming && 'entityId' in editor.naming && editor.naming.entityId).toBe(forest);
	});

	it('renames the forest double clicked when nothing was selected', async () => {
		const { editor, forest } = await forestInRealm();
		await onCanvas(editor);
		editor.select(undefined);
		doubleClick(editor.screenOf(IN_FOREST));
		await expect
			.poll(() => editor.naming && 'entityId' in editor.naming && editor.naming.entityId)
			.toBe(forest);
		await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS * 2));
		expect(editor.selectedId).toBe(forest);
	});

	it('lets a click on the selected forest go under it only while nothing else is chosen or taken up meanwhile', async () => {
		const { editor, forest, holt } = await forestInRealm();
		const meanwhile = [
			() => editor.escape(),
			() => editor.centerNamed(holt),
			() => editor.startPlacing(forest),
			() => {
				editor.tool = 'pan';
			},
		];
		for (const act of meanwhile) {
			editor.tool = 'select';
			editor.stopPlacing();
			editor.select(forest);
			const click = editor.clickAt(editor.pageOf(IN_FOREST));
			// While the click waits to be sure it is no double click.
			await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS / 2));
			act();
			const chosen = editor.selectedId;
			await click;
			expect(editor.selectedId).toBe(chosen);
		}
	});

	it('selects the forest clicked in a selected realm, not the land under the realm', async () => {
		const { editor, forest, realm } = await forestInRealm();
		editor.select(realm);
		await editor.clickAt(editor.pageOf(IN_FOREST));
		expect(editor.selectedId).toBe(forest);
		// The same spot again goes under it: the realm, then the land.
		await editor.clickAt(editor.pageOf(IN_FOREST));
		expect(editor.selectedId).toBe(realm);
	});
});
