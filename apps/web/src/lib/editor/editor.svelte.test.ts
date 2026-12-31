import {
	createSession,
	moveSeed,
	nameThing,
	paintStroke,
	readWorld,
	removeEntity,
	renameEntity,
	setWorldSetting,
	setWorldStyle,
} from '@map/doc';
import { type Derived, type DeriveInput, deriveMap } from '@map/engine';
import { DEFAULT_STYLE, inkStyle, parchmentStyle, WORLD_SETTINGS, worldConfig } from '@map/packs';
import { LABEL_LEGIBILITY, labelCapM } from '@map/render-pixi';
import { DEFAULT_TYPEFACE, type FaceId } from '@map/text';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { notify } from '../notify';
import { immediateEngine, testWorld } from '../testing/test-world';
import type { OpenWorld } from '../worlds/worlds';
import {
	BRUSH_DEFAULT_PX,
	BRUSH_MAX_PX,
	BRUSH_MIN_PX,
	CORRIDOR_MAX_PX,
	CORRIDOR_OF_BRUSH,
	MAX_MAGNIFICATION,
	MIN_MAGNIFICATION,
	ZOOM_STEP,
} from './config';
import { deriveInput, mapState } from './derive-input';
import { Editor } from './editor.svelte';
import type { Engine } from './engine-client';
import { faces } from './faces';
import { readable } from './readable-names';
import { sliderEnds } from './setting-readout';
import { toolById } from './tools';
import { fittedView, pixelsPerMeter, worldToScreen } from './view';

const SQUARE_HALF_M = 200_000;
const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 40_000;

function square(cx: number): Float64Array {
	return Float64Array.from([
		cx - SQUARE_HALF_M,
		-SQUARE_HALF_M,
		cx + SQUARE_HALF_M,
		-SQUARE_HALF_M,
		cx + SQUARE_HALF_M,
		SQUARE_HALF_M,
		cx - SQUARE_HALF_M,
		SQUARE_HALF_M,
	]);
}

/** An engine whose derives finish only when the test says so, and which records each request. */
function controlledEngine() {
	const requests: { input: DeriveInput; resolve: (d: Derived) => void }[] = [];
	const engine: Engine = {
		...immediateEngine,
		derive: (_id, input) => new Promise<Derived>((resolve) => requests.push({ input, resolve })),
	};
	/** Finishes the oldest unfinished derive, and lets the editor take its result. */
	let settled = 0;
	const settle = async () => {
		const job = requests[settled];
		settled += 1;
		if (job) job.resolve(deriveMap(job.input));
		await Promise.resolve();
		await Promise.resolve();
	};
	return { engine, requests, settle };
}

describe('Editor', () => {
	it('asks for nothing of a world opened by its public link to be stored, and for its own to be', async () => {
		const asked: (boolean | undefined)[] = [];
		const engine: Engine = {
			...immediateEngine,
			derive: (id, input, kept) => {
				asked.push(kept);
				return immediateEngine.derive(id, input);
			},
		};
		for (const byPublicLink of [true, undefined] as const) {
			const editor = new Editor({ ...testWorld(), byPublicLink }, engine);
			await vi.waitFor(() => expect(editor.scene).toBeDefined());
			editor.destroy();
		}
		expect(asked).toEqual([false, true]);
	});

	it('paints through document commands, then undoes and redoes', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		expect(editor.layers.surface).toHaveLength(1);
		expect(editor.canUndo).toBe(true);
		editor.undo();
		expect(editor.layers.surface).toHaveLength(0);
		expect(editor.canRedo).toBe(true);
		editor.redo();
		expect(editor.layers.surface).toHaveLength(1);
		expect(editor.canRedo).toBe(false);
	});

	it('clears redo history on a new stroke', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.undo();
		editor.paint(LAND, [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		expect(editor.canRedo).toBe(false);
	});

	it('derives one map at a time, and then whatever is newest', async () => {
		const { engine, requests, settle } = controlledEngine();
		const editor = new Editor(testWorld(), engine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.paint(LAND, [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		editor.paint(LAND, [square(SQUARE_HALF_M * 8)], CORRIDOR_M);
		// Only the first derive is running; the strokes painted since wait their turn together.
		expect(requests).toHaveLength(1);
		await settle();
		expect(requests).toHaveLength(2);
		expect(requests[1]?.input.layers.surface).toHaveLength(3);
		await settle();
		expect(editor.sceneRevision).toBe(editor.revision);
		expect(requests).toHaveLength(2);
	});

	// Regression: a derive that failed left the map behind the world, and nothing was said.
	it('says once that the map could not be drawn, and again only after one that could', async () => {
		const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
		onTestFinished(() => {
			said.mockRestore();
		});
		let failing = false;
		const engine: Engine = {
			...immediateEngine,
			derive: (id, input) =>
				failing ? Promise.reject(new Error('worker gone')) : immediateEngine.derive(id, input),
		};
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => {
			quiet.mockRestore();
		});
		const editor = new Editor(testWorld(), engine);
		await vi.waitFor(() => expect(editor.sceneRevision).toBe(editor.revision));
		const { scene } = editor;
		failing = true;
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		await vi.waitFor(() => expect(said).toHaveBeenCalledOnce());
		expect(editor.waitingSince).toBeUndefined();
		expect(editor.scene).toBe(scene);
		editor.paint(LAND, [square(SQUARE_HALF_M * 2)], CORRIDOR_M);
		await vi.waitFor(() => expect(quiet).toHaveBeenCalledTimes(2));
		expect(said).toHaveBeenCalledOnce();
		failing = false;
		editor.paint(LAND, [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		await vi.waitFor(() => expect(editor.sceneRevision).toBe(editor.revision));
		failing = true;
		editor.paint(LAND, [square(SQUARE_HALF_M * 8)], CORRIDOR_M);
		await vi.waitFor(() => expect(said).toHaveBeenCalledTimes(2));
	});

	it('leaves it to the page to say that the first map could not be drawn, and is no longer waited for', async () => {
		const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => {
			said.mockRestore();
			quiet.mockRestore();
		});
		const derive = () => Promise.reject(new Error('worker gone'));
		const editor = new Editor(testWorld(), { ...immediateEngine, derive });
		expect(editor.undrawn).toBe(false);
		await vi.waitFor(() => expect(editor.undrawn).toBe(true));
		expect(editor.waitingSince).toBeUndefined();
		expect(said).not.toHaveBeenCalled();
	});

	// Regression: a derive asked for before the editor was destroyed ran after it, and its world's
	// worker, made again for it, was never closed.
	it('derives nothing more once destroyed', async () => {
		const { engine, requests, settle } = controlledEngine();
		const editor = new Editor(testWorld(), engine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.destroy();
		await settle();
		expect(requests).toHaveLength(1);
	});

	it('knows since when the map has been behind the world, until it has caught up', async () => {
		const { engine, settle } = controlledEngine();
		const before = performance.now();
		const editor = new Editor(testWorld(), engine);
		// A world just opened waits for its first map.
		expect(editor.waitingSince).toBeGreaterThanOrEqual(before);
		await settle();
		expect(editor.waitingSince).toBeUndefined();
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		const since = editor.waitingSince;
		expect(since).toBeGreaterThanOrEqual(before);
		// A second change while the first is on its way is the same wait, counted from the first.
		editor.paint(LAND, [square(SQUARE_HALF_M * 3)], CORRIDOR_M);
		expect(editor.waitingSince).toBe(since);
		await settle();
		expect(editor.waitingSince).toBe(since);
		await settle();
		expect(editor.waitingSince).toBeUndefined();
	});

	describe('a map prepared ahead', () => {
		const ISLE = 'ent_isle';
		const ISLE_SEED = { x: 0, y: 0 };

		/** A world with a named land on it, and its map as the worlds page would have had it derived. */
		function preparedWorld() {
			const world = testWorld();
			paintStroke(world.session, {
				id: 'op_before',
				target: LAND,
				shape: [square(0)],
				corridorM: CORRIDOR_M,
				roughness: 1,
				now: 0,
			});
			nameThing(world.session, { id: ISLE, type: 'landmass', seed: ISLE_SEED, name: 'Isle' });
			const input = deriveInput(mapState(world.meta, readWorld(world.doc), world.summary.name));
			return { world, prepared: { input, derived: deriveMap(input) } };
		}

		it('is shown at once, and the engine is asked for nothing until the world changes', async () => {
			const { world, prepared } = preparedWorld();
			const { engine, requests, settle } = controlledEngine();
			const editor = new Editor(world, engine, prepared);
			expect(requests).toHaveLength(0);
			expect(editor.scene).toBe(prepared.derived.scene);
			expect(editor.sceneRevision).toBe(editor.revision);
			expect(editor.waitingSince).toBeUndefined();
			// The ground under the pointer is the prepared map's: a stroke can start on its land.
			expect(editor.canPaintAt({ x: 0, y: 0 })).toBe(true);
			editor.paint(LAND, [square(SQUARE_HALF_M * 3)], CORRIDOR_M);
			expect(requests).toHaveLength(1);
			expect(requests[0]?.input.layers.surface).toHaveLength(2);
			expect(editor.waitingSince).toBeDefined();
			await settle();
			expect(editor.sceneRevision).toBe(editor.revision);
		});

		it('is passed over when the world has changed since: the map is derived as ever', async () => {
			const { world, prepared } = preparedWorld();
			paintStroke(world.session, {
				id: 'op_since',
				target: LAND,
				shape: [square(SQUARE_HALF_M * 3)],
				corridorM: CORRIDOR_M,
				roughness: 1,
				now: 0,
			});
			const { engine, requests, settle } = controlledEngine();
			const editor = new Editor(world, engine, prepared);
			expect(editor.scene).toBeUndefined();
			expect(requests).toHaveLength(1);
			expect(editor.waitingSince).toBeDefined();
			await settle();
			expect(editor.scene).not.toBe(prepared.derived.scene);
			expect(editor.sceneRevision).toBe(editor.revision);
		});

		it.each<[string, (world: OpenWorld) => void]>([
			['been given another style', (world) => setWorldStyle(world.session, inkStyle.id)],
			[
				'been set otherwise',
				(world) => setWorldSetting(world.session, { id: 'weather.rain', value: 0 }),
			],
			[
				'had a name pointed elsewhere',
				(world) => moveSeed(world.session, { id: ISLE, seed: { x: SQUARE_HALF_M / 2, y: 0 } }),
			],
			['lost a name', (world) => removeEntity(world.session, ISLE)],
			// Names are set on the map: one that says otherwise is another map.
			['renamed a thing', (world) => renameEntity(world.session, { id: ISLE, name: 'Farhold' })],
		])('is passed over when the world has %s since', (_, change) => {
			const { world, prepared } = preparedWorld();
			change(world);
			const { engine, requests } = controlledEngine();
			const editor = new Editor(world, engine, prepared);
			expect(editor.scene).toBeUndefined();
			expect(requests).toHaveLength(1);
			expect(JSON.stringify(requests[0]?.input)).not.toBe(JSON.stringify(prepared.input));
		});

		it('shows at once where its names stand', () => {
			const { world, prepared } = preparedWorld();
			const { engine, requests } = controlledEngine();
			const editor = new Editor(world, engine, prepared);
			expect(requests).toHaveLength(0);
			expect(editor.places.get(ISLE)?.thing).toEqual({ type: 'landmass' });
		});

		it('asks for the map the engine was asked for ahead: the same request, key for key', () => {
			const { world, prepared } = preparedWorld();
			const { engine, requests } = controlledEngine();
			new Editor(world, engine);
			expect(JSON.stringify(requests[0]?.input)).toBe(JSON.stringify(prepared.input));
		});
	});

	describe('where a world opens', () => {
		const CANVAS = { widthPx: 1_000, heightPx: 600 };
		/** East of the world's middle, so a view on it is told from one on the middle. */
		const ISLAND_X_M = 1_200_000;
		/** About what a docked panel covers. */
		const PANEL_PX = 300;

		/** A world with an island east of its middle, and its map derived ahead. */
		function islandWorld() {
			const world = testWorld();
			paintStroke(world.session, {
				id: 'op_island',
				target: LAND,
				shape: [square(ISLAND_X_M)],
				corridorM: CORRIDOR_M,
				roughness: 1,
				now: 0,
			});
			const input = deriveInput(mapState(world.meta, readWorld(world.doc), world.summary.name));
			return { world, prepared: { input, derived: deriveMap(input) } };
		}

		it('opens where it was last looked at, inside the world and no closer than a zoom reaches', () => {
			const lookedAt = { centerX: 250_000, centerY: -90_000, magnification: 5 };
			expect(new Editor(testWorld(), immediateEngine, undefined, { lookedAt }).view).toEqual(
				lookedAt,
			);
			const editor = new Editor(testWorld(), immediateEngine, undefined, {
				lookedAt: { centerX: 9e9, centerY: 0, magnification: 99 },
			});
			expect(editor.view).toEqual({
				centerX: editor.bounds.maxX,
				centerY: 0,
				magnification: MAX_MAGNIFICATION,
			});
		});

		it('opens on its land where asked to, once its map and the canvas’s size are known', () => {
			const { world, prepared } = islandWorld();
			const editor = new Editor(world, immediateEngine, prepared, { onLand: true });
			const home = editor.view;
			expect(home.centerX).toBe(0);
			editor.resize(CANVAS);
			expect(Math.abs(editor.view.centerX - ISLAND_X_M)).toBeLessThan(SQUARE_HALF_M);
			expect(editor.view.magnification).toBeGreaterThan(home.magnification);
			// Once: the view is the person's from then on.
			editor.fitWorld();
			const fitted = editor.view;
			editor.resize({ widthPx: 800, heightPx: 600 });
			expect(editor.view).toBe(fitted);
		});

		it('opens on its land with clear water on every side, whatever shape the canvas is', () => {
			for (const canvas of [LAPTOP, PHONE]) {
				const { world, prepared } = islandWorld();
				const editor = new Editor(world, immediateEngine, prepared, { onLand: true });
				editor.resize(canvas);
				const { minX, maxX, minY, maxY } = editor.pageShown;
				expect(minX).toBeLessThan(ISLAND_X_M - SQUARE_HALF_M);
				expect(maxX).toBeGreaterThan(ISLAND_X_M + SQUARE_HALF_M);
				expect(minY).toBeLessThan(-SQUARE_HALF_M);
				expect(maxY).toBeGreaterThan(SQUARE_HALF_M);
			}
		});

		it('keeps a fitted world fitted beside a panel, and again once the panel closes', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			editor.resize(LAPTOP);
			editor.fitWorld();
			const alone = editor.view;
			editor.resize({ ...LAPTOP, coveredPx: PANEL_PX });
			const east = worldToScreen(
				{ x: editor.bounds.maxX, y: 0 },
				editor.view,
				editor.bounds,
				editor.viewport,
			);
			expect(east.x).toBeLessThan(LAPTOP.widthPx - PANEL_PX);
			editor.resize(LAPTOP);
			expect(editor.view).toEqual(alone);
			// A view the user moved stays where it is.
			editor.zoomIn();
			const moved = editor.view;
			editor.resize({ ...LAPTOP, coveredPx: PANEL_PX });
			expect(editor.view).toBe(moved);
		});

		// Regression: land as wide as its world opened with the zoom's card over the legend.
		it('opens a world its land fills as Fit world shows it, clear of the zoom’s card', async () => {
			const WIDE = { widthPx: 1440, heightPx: 700 };
			const { world, prepared } = await continentWorld({ named: false });
			const editor = new Editor(world, immediateEngine, prepared, { onLand: true });
			editor.resize(WIDE);
			expect(editor.view).toEqual(fittedView(editor.bounds, WIDE));
		});

		/** A continent of a world's width and half its height, named or not, with its map derived ahead, its names set. */
		async function continentWorld({ named }: { named: boolean }) {
			const world = testWorld();
			const half = { x: CONTINENT_HALF_X_M, y: CONTINENT_HALF_Y_M };
			paintStroke(world.session, {
				id: 'op_continent',
				target: LAND,
				shape: [
					Float64Array.from([-half.x, -half.y, half.x, -half.y, half.x, half.y, -half.x, half.y]),
				],
				corridorM: CORRIDOR_M,
				roughness: 1,
				now: 0,
			});
			if (named)
				nameThing(world.session, {
					id: 'ent_main',
					type: 'landmass',
					seed: { x: 0, y: 0 },
					name: 'Aldria',
				});
			const read = await faces(DEFAULT_TYPEFACE);
			const input = deriveInput(mapState(world.meta, readWorld(world.doc), world.summary.name));
			return { world, read, prepared: { input, derived: deriveMap({ ...input, faces: read }) } };
		}
		const PHONE = { widthPx: 390, heightPx: 790 };
		const LAPTOP = { widthPx: 1440, heightPx: 900 };
		const CONTINENT_HALF_X_M = 3_000_000;
		const CONTINENT_HALF_Y_M = 1_500_000;

		/** How tall the capitals of the editor's largest name stand on screen. */
		function largestCapPx(editor: Editor): number {
			const ppm = pixelsPerMeter(editor.view, editor.bounds, editor.viewport);
			return Math.max(
				...(editor.scene?.labels ?? []).map((label) => {
					const face = editor.faces?.get(label.face as FaceId);
					return face ? labelCapM(label, face) * ppm : 0;
				}),
			);
		}

		it('opens close enough on a phone that its largest name is drawn whole, whichever is known last', async () => {
			for (const facesFirst of [true, false]) {
				const { world, read, prepared } = await continentWorld({ named: true });
				const editor = new Editor(world, immediateEngine, prepared, { onLand: true });
				if (facesFirst) editor.faces = read;
				editor.resize(PHONE);
				if (!facesFirst) {
					expect(largestCapPx(editor) || 0).toBe(0);
					editor.faces = read;
				}
				expect(largestCapPx(editor)).toBeCloseTo(LABEL_LEGIBILITY.fullPx, 6);
				expect(Math.abs(editor.view.centerX)).toBeLessThan(CONTINENT_HALF_X_M);
			}
		});

		it('opens as framed where its names read already, where it has none, and once the view has moved', async () => {
			const laptop = await continentWorld({ named: true });
			const framedOnly = new Editor(laptop.world, immediateEngine, laptop.prepared, {
				onLand: true,
			});
			framedOnly.resize(LAPTOP);
			const near = await continentWorld({ named: true });
			const legible = new Editor(near.world, immediateEngine, near.prepared, { onLand: true });
			legible.faces = near.read;
			legible.resize(LAPTOP);
			expect(largestCapPx(legible)).toBeGreaterThan(LABEL_LEGIBILITY.fullPx);
			expect(legible.view).toEqual(framedOnly.view);

			const blank = await continentWorld({ named: false });
			const unnamed = new Editor(blank.world, immediateEngine, blank.prepared, { onLand: true });
			unnamed.faces = blank.read;
			unnamed.resize(PHONE);
			const framed = unnamed.view;
			const later = await continentWorld({ named: true });
			const moved = new Editor(later.world, immediateEngine, later.prepared, { onLand: true });
			moved.resize(PHONE);
			moved.zoomOut();
			const zoomed = moved.view;
			moved.faces = later.read;
			expect(moved.view).toBe(zoomed);
			expect(unnamed.view).toBe(framed);
		});

		it('opens a blank world at its middle, close enough to read a village’s name on any canvas', async () => {
			const read = await faces(DEFAULT_TYPEFACE);
			for (const canvas of [CANVAS, LAPTOP, { widthPx: 2_560, heightPx: 1_300 }]) {
				const blank = new Editor(testWorld(), immediateEngine, undefined, { onLand: true });
				blank.resize(canvas);
				expect(blank.view).toMatchObject({ centerX: 0, centerY: 0 });
				blank.faces = read;
				blank.setSetting('weather.rain', 0);
				blank.paint(LAND, [square(0)], CORRIDOR_M);
				blank.tool = 'point';
				await expect.poll(() => blank.sceneRevision).toBe(blank.revision);
				await blank.putPointAt({ x: 0, y: 0 }, true);
				blank.commitName('Holt');
				await expect.poll(() => blank.scene?.labels?.length).toBe(1);
				const [holt] = blank.scene?.labels ?? [];
				// It can be read at the size the map sets it, with no enlarging.
				expect(holt && readable(holt, read, blank.pixelsPerMeter)).toBe(holt);
			}
		});

		it('stays where it opened where it is not asked to, and where the view was moved first', () => {
			const { world, prepared } = islandWorld();
			const unasked = new Editor(world, immediateEngine, prepared);
			const unaskedHome = unasked.view;
			unasked.resize(CANVAS);
			expect(unasked.view).toBe(unaskedHome);

			const moved = islandWorld();
			const editor = new Editor(moved.world, immediateEngine, moved.prepared, { onLand: true });
			editor.zoomIn();
			const zoomed = editor.view;
			editor.resize(CANVAS);
			expect(editor.view).toBe(zoomed);
		});
	});

	it('picks up strokes another author adds, but undoes only its own', () => {
		const world = testWorld();
		const editor = new Editor(world, immediateEngine);
		const collaborator = createSession(world.doc, 'collaborator');
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		paintStroke(collaborator, {
			id: 'op_collaborator',
			target: LAND,
			shape: [square(SQUARE_HALF_M * 4)],
			corridorM: CORRIDOR_M,
			roughness: 1,
			now: 0,
		});
		expect(editor.layers.surface.map((op) => op.id)).toContain('op_collaborator');
		editor.undo();
		expect(editor.layers.surface.map((op) => op.id)).toEqual(['op_collaborator']);
		collaborator.undo.destroy();
	});

	it('reports saving until the write is committed', async () => {
		let commit: () => void = () => {};
		const world = {
			...testWorld(),
			flush: () =>
				new Promise<void>((resolve) => {
					commit = resolve;
				}),
		};
		const editor = new Editor(world, immediateEngine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		expect(editor.saveState).toBe('saving');
		commit();
		await Promise.resolve();
		await Promise.resolve();
		expect(editor.saveState).toBe('saved');
	});

	it('never paints thinner than the map holds, and resizes from the size that paints', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.viewport = { widthPx: 1400, heightPx: 900 };
		editor.view = { ...editor.view, magnification: MAX_MAGNIFICATION };
		editor.brushPx = BRUSH_MIN_PX;
		expect(editor.brush.finestPx).toBeGreaterThan(BRUSH_MIN_PX);
		expect(editor.brush.paintPx).toBe(editor.brush.finestPx);
		expect(editor.canShrinkBrush).toBe(false);
		editor.resizeBrush(-1);
		expect(editor.brush.paintPx).toBe(editor.brush.finestPx);
		editor.resizeBrush(1);
		expect(editor.brush.paintPx).toBeGreaterThan(editor.brush.finestPx);
	});

	it('returns to the chosen brush when zooming back out', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.viewport = { widthPx: 1400, heightPx: 900 };
		editor.brushPx = BRUSH_MIN_PX + 2;
		editor.view = { ...editor.view, magnification: MAX_MAGNIFICATION };
		expect(editor.brush.paintPx).toBeGreaterThan(editor.brushPx);
		editor.view = { ...editor.view, magnification: MIN_MAGNIFICATION };
		expect(editor.brush.paintPx).toBe(BRUSH_MIN_PX + 2);
	});

	it('gives fine brushes fine precision and caps broad ones', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.viewport = { widthPx: 1400, heightPx: 900 };
		editor.brushPx = BRUSH_DEFAULT_PX;
		expect(editor.brush.corridorPx).toBeCloseTo(BRUSH_DEFAULT_PX * CORRIDOR_OF_BRUSH);
		editor.brushPx = BRUSH_MAX_PX;
		expect(editor.brush.corridorPx).toBe(CORRIDOR_MAX_PX);
	});

	it('keeps the scale bar equal to the finest solid grid square at every zoom', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.viewport = { widthPx: 1400, heightPx: 900 };
		editor.gridShown = true;
		for (
			let magnification = MIN_MAGNIFICATION;
			magnification <= MAX_MAGNIFICATION;
			magnification *= ZOOM_STEP
		) {
			editor.view = { ...editor.view, magnification };
			const solid = editor.gridLevels.at(-1);
			expect(solid?.strength).toBe(1);
			expect(editor.scale.meters).toBe(solid?.meters);
		}
		editor.gridShown = false;
		expect(editor.gridLevels).toEqual([]);
	});

	it('measures by dragging, straightens with Shift, and clears', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.startMeasure({ x: 0, y: 0 });
		editor.moveMeasure({ x: 100_000, y: 4_000 }, true);
		expect(editor.measurement?.to.y).toBeCloseTo(0);
		expect(editor.measuring).toBe(true);
		editor.endMeasure();
		editor.moveMeasure({ x: 500_000, y: 0 }, false);
		expect(editor.measurement?.to.x).toBeCloseTo(100_000);
		editor.clearMeasurement();
		expect(editor.measurement).toBeUndefined();
	});

	it('measures how far apart the places at the ends lie, not how far apart they are drawn', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.paint({ layer: 'relief', value: 'mountains' }, [square(0)], CORRIDOR_M);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		// The highest place in sight on the mountains: drawn farthest up the page, and found
		// again under the pointer where it is drawn.
		const PROBES = 24;
		let high = { x: 0, y: 0 };
		let liftM = 0;
		for (let i = 0; i < PROBES; i++) {
			for (let j = 0; j < PROBES; j++) {
				const place = {
					x: -SQUARE_HALF_M + ((i + 0.5) / PROBES) * SQUARE_HALF_M * 2,
					y: -SQUARE_HALF_M + ((j + 0.5) / PROBES) * SQUARE_HALF_M * 2,
				};
				const drawn = editor.pageOf(place);
				const seen = Math.abs(editor.groundPoint(drawn).y - place.y) < 1;
				if (seen && place.y - drawn.y > liftM) {
					high = place;
					liftM = place.y - drawn.y;
				}
			}
		}
		const MIN_LIFT_M = 1_000;
		expect(liftM).toBeGreaterThan(MIN_LIFT_M);
		// Out on the sea to the south, the ground is drawn where it lies.
		const SEA_PAST_M = 100_000;
		const low = { x: high.x, y: SQUARE_HALF_M + SEA_PAST_M };
		expect(editor.pageOf(low)).toEqual(low);
		editor.startMeasure(editor.pageOf(low));
		editor.moveMeasure(editor.pageOf(high), false);
		editor.endMeasure();
		expect(editor.measuredM).toBeCloseTo(low.y - high.y, 0);
	});

	it('offers the content pack classes plus Clear for area tools', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const relief = editor.areaOptions('relief');
		expect(relief.map((option) => option.value)).toEqual([
			...editor.content.relief.map((cls) => cls.id),
			null,
		]);
		expect(editor.paintTarget(toolById('relief'))).toEqual({
			layer: 'relief',
			value: editor.content.relief[0]?.id,
		});
		editor.chooseAreaOption('relief', relief.length - 1);
		expect(editor.paintTarget(toolById('relief'))).toEqual({ layer: 'relief', value: null });
		editor.chooseAreaOption('relief', relief.length + 5);
		expect(editor.areaClass.relief).toBeNull();
		expect(editor.paintTarget(toolById('pan'))).toBeUndefined();
	});

	describe('world settings', () => {
		const rain = WORLD_SETTINGS.find((setting) => setting.id === 'weather.rain');
		if (!rain) throw new Error('the packs list a rain setting');

		it('lists every setting at the packs’ value until the world sets its own', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			const packs = worldConfig(editor.style);
			expect(editor.settingStates.map((state) => state.setting.id)).toEqual(
				WORLD_SETTINGS.map((setting) => setting.id),
			);
			for (const state of editor.settingStates) {
				expect(state.own).toBe(false);
				expect(state.value).toBe(state.setting.read(packs));
			}
		});

		it('sets a value in whole steps, derives with it, and undoes it in one step', async () => {
			const { engine, requests, settle } = controlledEngine();
			const editor = new Editor(testWorld(), engine);
			await settle();
			editor.setSetting(rain.id, 1.5234);
			const state = editor.settingStates.find(({ setting }) => setting.id === rain.id);
			expect(state).toMatchObject({ value: 1.53, own: true });
			expect(requests.at(-1)?.input.settings).toEqual({ [rain.id]: 1.53 });
			editor.undo();
			expect(editor.settings).toEqual({});
		});

		it('keeps a value within its setting’s range', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			editor.setSetting(rain.id, 99);
			expect(editor.settings[rain.id]).toBe(sliderEnds(rain).max);
		});

		it('clears the world’s value on reset, and when set back to the packs’ own', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			const packs = rain.read(worldConfig(editor.style));
			editor.setSetting(rain.id, 0.2);
			editor.resetSetting(rain.id);
			expect(editor.settings).toEqual({});
			editor.setSetting(rain.id, 0.2);
			editor.setSetting(rain.id, packs);
			expect(editor.settings).toEqual({});
		});

		it('ignores ids no setting has', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			editor.setSetting('weather.mood', 3);
			expect(editor.settings).toEqual({});
		});
	});

	// Regression: the cursor judged the point on the page and the press the ground drawn
	// there, so over lifted ground at the world's edge the cursor promised what a press
	// would not do.
	describe('style', () => {
		it('draws a new world in the default style, and in another as one undo step each', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			expect(editor.style).toBe(DEFAULT_STYLE);
			editor.setStyle(inkStyle.id);
			expect(editor.style).toBe(inkStyle);
			editor.setStyle(parchmentStyle.id);
			expect(editor.style).toBe(parchmentStyle);
			editor.setStyle(parchmentStyle.id);
			editor.undo();
			expect(editor.style).toBe(inkStyle);
			editor.undo();
			expect(editor.style).toBe(DEFAULT_STYLE);
			expect(editor.canUndo).toBe(false);
		});

		it('derives the map again in the new style', async () => {
			const { engine, requests, settle } = controlledEngine();
			const editor = new Editor(testWorld(), engine);
			await settle();
			editor.setStyle(inkStyle.id);
			expect(requests.at(-1)?.input.style).toBe(inkStyle);
		});

		// A scene drawn in another style's colors would flash wrong for a frame on every switch.
		it('keeps each scene with the style it was derived in until the next one lands', async () => {
			const { engine, settle } = controlledEngine();
			const editor = new Editor(testWorld(), engine);
			await settle();
			editor.setStyle(inkStyle.id);
			expect(editor.style).toBe(inkStyle);
			expect(editor.sceneStyle).toBe(DEFAULT_STYLE);
			const before = editor.scene;
			await settle();
			expect(editor.sceneStyle).toBe(inkStyle);
			expect(editor.scene).not.toBe(before);
			expect(editor.scene?.terrain.wet).toEqual(inkStyle.terrain.wet);
		});

		it('keeps the world’s own settings across styles', () => {
			const editor = new Editor(testWorld(), immediateEngine);
			editor.setSetting('relief.tilt', 2.1);
			editor.setStyle(parchmentStyle.id);
			const tilt = editor.settingStates.find((state) => state.setting.id === 'relief.tilt');
			expect(tilt).toMatchObject({ value: 2.1, own: true });
		});

		it('opens a world in the style it was left in, and one it does not know in the default', () => {
			const styled = testWorld();
			setWorldStyle(styled.session, parchmentStyle.id);
			expect(new Editor(styled, immediateEngine).style).toBe(parchmentStyle);
			const unknown = testWorld();
			setWorldStyle(unknown.session, 'style:from-the-future');
			expect(new Editor(unknown, immediateEngine).style).toBe(DEFAULT_STYLE);
		});

		it('follows a collaborator who chooses another style', () => {
			const world = testWorld();
			const editor = new Editor(world, immediateEngine);
			const collaborator = createSession(world.doc, 'collaborator');
			setWorldStyle(collaborator, inkStyle.id);
			expect(editor.style).toBe(inkStyle);
			expect(editor.canUndo).toBe(false);
			collaborator.undo.destroy();
		});
	});

	describe('the world’s name', () => {
		it('is the one the world was opened under, and another once retitled, here and in what is exported', () => {
			const world = testWorld();
			const editor = new Editor(world, immediateEngine);
			expect(editor.name).toBe('Test');
			editor.retitle('Hollin');
			expect(editor.name).toBe('Hollin');
			expect(world.summary.name).toBe('Hollin');
		});

		it('derives the map again only where its sheet shows the name', async () => {
			const { engine, requests, settle } = controlledEngine();
			const editor = new Editor(testWorld(), engine);
			await settle();
			editor.retitle('Hollin');
			expect(requests).toHaveLength(1);
			expect(editor.waitingSince).toBeUndefined();
			editor.setSheet(['title']);
			await settle();
			editor.retitle('Cragholm');
			expect(requests.at(-1)?.input.sheet?.title).toBe('Cragholm');
			expect(requests).toHaveLength(3);
			editor.retitle('Cragholm');
			expect(requests).toHaveLength(3);
		});
	});

	it('lets a stroke start wherever the ground under the pointer is in the world', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const { minY } = editor.bounds;
		const HALF_M = 190_000;
		const BEYOND_M = 500;
		const atEdge = [
			Float64Array.from([
				-HALF_M,
				minY,
				HALF_M,
				minY,
				HALF_M,
				minY + HALF_M * 2,
				-HALF_M,
				minY + HALF_M * 2,
			]),
		];
		editor.paint(LAND, atEdge, CORRIDOR_M);
		editor.paint({ layer: 'relief', value: 'mountains' }, atEdge, CORRIDOR_M);
		// Tilted as far as it goes, peaks standing near the edge are drawn past it.
		const tilt = WORLD_SETTINGS.find((setting) => setting.id === 'relief.tilt');
		editor.setSetting('relief.tilt', tilt?.max ?? 0);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		const beyond = Array.from({ length: 80 }, (_, k) => ({
			x: -HALF_M + (k + 0.5) * (HALF_M / 40),
			y: minY - BEYOND_M,
		}));
		const overPeaks = beyond.filter((page) => editor.groundPoint(page).y > minY);
		expect(overPeaks.length).toBeGreaterThan(0);
		for (const page of overPeaks) expect(editor.canPaintAt(page)).toBe(true);
		// Out over open water beyond the edge, there is nothing to paint on.
		expect(editor.canPaintAt({ x: HALF_M * 4, y: minY - BEYOND_M })).toBe(false);
		expect(editor.canPaintAt({ x: 0, y: 0 })).toBe(true);
	});

	it('paints relief and cover as their own layers, one undo per stroke', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.paint({ layer: 'relief', value: 'mountains' }, [square(0)], CORRIDOR_M);
		editor.paint({ layer: 'cover', value: 'forest' }, [square(0)], CORRIDOR_M);
		expect(editor.strokeCount).toBe(3);
		expect(editor.layers.cover.map((op) => op.value)).toEqual(['forest']);
		editor.undo();
		expect(editor.layers.cover).toHaveLength(0);
		expect(editor.layers.relief).toHaveLength(1);
	});
});
