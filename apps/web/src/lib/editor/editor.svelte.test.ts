import { createSession, createWorldDoc, paintStroke, readMeta } from '@map/doc';
import { type Derived, type DeriveInput, deriveMap } from '@map/engine';
import { describe, expect, it } from 'vitest';
import { NEW_WORLD_INIT, type OpenWorld } from '../worlds/worlds';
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
import { Editor } from './editor.svelte';
import type { Engine } from './engine-client';
import { toolById } from './tools';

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

function testWorld(): OpenWorld {
	const doc = createWorldDoc(NEW_WORLD_INIT);
	return {
		summary: { id: 'world_test', name: 'Test', createdAt: 0, updatedAt: 0 },
		meta: readMeta(doc),
		doc,
		session: createSession(doc, 'tester'),
		flush: async () => {},
		close: async () => {},
	};
}

const immediateEngine: Engine = {
	derive: async (_id, input) => deriveMap(input),
	preview: async () => [],
	close: async () => {},
};

/** An engine whose derive results resolve only when the test says so, in any order. */
function controlledEngine() {
	const pending: { input: DeriveInput; resolve: (d: Derived) => void }[] = [];
	const engine: Engine = {
		...immediateEngine,
		derive: (_id, input) => new Promise<Derived>((resolve) => pending.push({ input, resolve })),
	};
	const settle = (index: number) => {
		const job = pending[index];
		if (job) job.resolve(deriveMap(job.input));
	};
	return { engine, settle };
}

describe('Editor', () => {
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

	it('shows only the newest result when results arrive out of order', async () => {
		const { engine, settle } = controlledEngine();
		const editor = new Editor(testWorld(), engine);
		editor.paint(LAND, [square(0)], CORRIDOR_M);
		editor.paint(LAND, [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		const newest = editor.revision;
		settle(newest - 1);
		await Promise.resolve();
		expect(editor.sceneRevision).toBe(newest);
		settle(newest - 2);
		await Promise.resolve();
		expect(editor.sceneRevision).toBe(newest);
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
		editor.grid = 'lines';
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
		editor.grid = 'off';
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
