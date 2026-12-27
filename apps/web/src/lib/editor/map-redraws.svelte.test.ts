// The map is drawn when something on it changes, and only then: a frame of a large map is the most
// work the page does, and a pointer moves sixty times a second.
import '../../routes/layout.css';
import { placePiece, placePoint } from '@map/doc';
import { MapRenderer } from '@map/render-pixi';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { durationMs } from '../theme/duration';
import { Editor } from './editor.svelte';
import type { Engine } from './engine-client';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 1_500_000;
/** With nothing drawn for this long, the map is at rest. */
const REST_MS = 250;
const MOVES = 6;

let draws = 0;
beforeEach(() => {
	const gl = WebGL2RenderingContext.prototype;
	const { drawElements } = gl;
	gl.drawElements = function (...args) {
		draws += 1;
		drawElements.apply(this, args);
	};
	onTestFinished(() => {
		gl.drawElements = drawElements;
	});
});

async function atRest(): Promise<void> {
	for (let seen = -1; seen !== draws; ) {
		seen = draws;
		await new Promise((resolve) => setTimeout(resolve, REST_MS));
	}
}

/** How many draw calls the map makes from here until it is at rest again. */
async function drawnBy(act: () => Promise<void>): Promise<number> {
	await atRest();
	const before = draws;
	await act();
	await atRest();
	return draws - before;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const canvas = () => page.getByRole('application', { name: 'Map canvas' }).element() as HTMLElement;
const ring = () => document.querySelector<SVGElement>('[data-slot="brush-ring"]');

function square(half: number): Float64Array {
	return Float64Array.from([-half, -half, half, -half, half, half, -half, half]);
}

/** A land that fills the canvas, at rest, with what a test adds to its world. */
async function shown({
	engine = immediateEngine,
	world = testWorld(),
	stage = 'places',
}: {
	engine?: Engine;
	world?: ReturnType<typeof testWorld>;
	stage?: Editor['stage'];
} = {}) {
	const editor = new Editor(world, engine);
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square(LAND_HALF_M)], CORRIDOR_M);
	editor.stage = stage;
	editor.gridShown = false;
	await render(EditorPart, { component: CanvasPart, editor });
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
	await expect.poll(() => editor.viewport.widthPx).toBe(canvas().getBoundingClientRect().width);
	editor.view = { centerX: 0, centerY: 0, magnification: 6 };
	await expect.poll(() => draws).toBeGreaterThan(0);
	await atRest();
	return editor;
}

/** Moves the pointer to a point of the canvas, from its middle. */
function pointer(type: string, { x, y }: Point, more: PointerEventInit = {}): void {
	const box = canvas().getBoundingClientRect();
	const clientX = box.left + box.width / 2 + x;
	const clientY = box.top + box.height / 2 + y;
	const init = { pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true };
	canvas().dispatchEvent(new PointerEvent(type, { ...init, clientX, clientY, ...more }));
}

async function moveAbout(): Promise<void> {
	for (let step = 1; step <= MOVES; step++) {
		pointer('pointermove', { x: step * 4, y: step * 3 });
		await nextFrame();
	}
}

function wheel(init: WheelEventInit): void {
	canvas().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
}

describe('the map while the pointer moves over it', () => {
	it('is drawn once for the land the pointer comes to, and not again while it stays on it', async () => {
		const editor = await shown();
		const came = await drawnBy(async () => pointer('pointermove', { x: 0, y: 0 }));
		expect(editor.pointed?.found).toHaveLength(1);
		expect(came).toBeGreaterThan(0);
		expect(await drawnBy(moveAbout)).toBe(0);
	});

	it('is not drawn for a brush that is not painting, whose ring follows the pointer', async () => {
		const editor = await shown({ stage: 'terrain' });
		pointer('pointermove', { x: 0, y: 0 });
		await expect.poll(ring).toBeTruthy();
		expect(await drawnBy(moveAbout)).toBe(0);
		const box = canvas().getBoundingClientRect();
		const drawn = ring()?.querySelector('circle')?.getBoundingClientRect();
		if (!drawn) throw new Error('no ring is drawn');
		expect(drawn.left + drawn.width / 2).toBeCloseTo(box.left + box.width / 2 + MOVES * 4, 0);
		expect(drawn.top + drawn.height / 2).toBeCloseTo(box.top + box.height / 2 + MOVES * 3, 0);
		// As wide as what it paints, with half its line past that on either side.
		expect(Math.abs(drawn.width - editor.brush.paintPx)).toBeLessThanOrEqual(2);
	});

	// Regression: two fingers on a trackpad moved the map and took the brush's ring along with it.
	it('keeps the brush’s ring under the pointer while two fingers pan the map', async () => {
		const editor = await shown({ stage: 'terrain' });
		pointer('pointermove', { x: 20, y: 10 });
		await expect.poll(ring).toBeTruthy();
		const at = () => ring()?.getBoundingClientRect();
		const before = at();
		const { centerX } = editor.view;
		wheel({ deltaX: 60, deltaY: 30 });
		await expect.poll(() => editor.view.centerX).not.toBe(centerX);
		await nextFrame();
		expect(at()?.left).toBeCloseTo(before?.left ?? 0, 1);
		expect(at()?.top).toBeCloseTo(before?.top ?? 0, 1);
	});
});

describe('the map while it is zoomed', () => {
	// Regression: in Terrain a measured line kept the width it was drawn with, four times too wide at 4×.
	it('draws a measured line again, so that it keeps its width on screen', async () => {
		const editor = await shown({ stage: 'terrain' });
		editor.tool = 'measure';
		pointer('pointerdown', { x: -40, y: 0 });
		pointer('pointermove', { x: 40, y: 0 });
		pointer('pointerup', { x: 40, y: 0 });
		await expect.poll(() => editor.measurement).toBeDefined();
		await atRest();
		const overlay = vi.spyOn(MapRenderer.prototype, 'setOverlay');
		onTestFinished(() => overlay.mockRestore());
		wheel({ deltaX: 40, deltaY: 0 });
		await nextFrame();
		expect(overlay).not.toHaveBeenCalled();
		wheel({ deltaY: -120, ctrlKey: true });
		await expect.poll(() => overlay.mock.lastCall?.[0].measure).toEqual(editor.measurement);
	});
});

describe('the names of the map', () => {
	// Regression: names that appear in turn popped onto the map, where the zoomed-out names fade.
	it('fade where a zoom changes them, and are there at once after an edit', async () => {
		const world = testWorld();
		placePoint(world.session, {
			entityId: 'e_holt',
			featureId: 'f_holt',
			kind: 'settlement',
			classId: 'village',
			name: 'Holt',
			at: { x: 0, y: 0 },
		});
		const editor = await shown({ world });
		const set = vi.spyOn(MapRenderer.prototype, 'setNames');
		onTestFinished(() => set.mockRestore());
		// Far enough out that the village's name is enlarged to be read.
		wheel({ deltaY: 240, ctrlKey: true });
		await expect.poll(() => set.mock.lastCall?.[1]).toBe(durationMs('--duration-base'));
		editor.paint(LAND, [square(LAND_HALF_M / 2)], CORRIDOR_M);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		await expect.poll(() => set.mock.lastCall?.[1]).toBe(0);
	});
});

describe('the map with something selected', () => {
	/** A land with a name, selected, and how many times the engine is asked what lies at a point. */
	async function selected() {
		let asked = 0;
		const engine: Engine = {
			...immediateEngine,
			pick: (...args) => {
				asked += 1;
				return immediateEngine.pick(...args);
			},
		};
		const editor = await shown({ engine });
		await editor.clickAt({ x: 0, y: 0 });
		editor.commitName('Aldmark');
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		await expect.poll(() => editor.selectedFound?.entityId).toBe(editor.selectedId);
		await atRest();
		return { editor, asked: () => asked };
	}

	it('asks for its outline once, however far the map is panned', async () => {
		const { editor, asked } = await selected();
		const before = asked();
		for (let step = 0; step < MOVES; step++) {
			wheel({ deltaX: 12, deltaY: 5 });
			await nextFrame();
		}
		await atRest();
		expect(asked()).toBe(before);
		expect(editor.outlines).toHaveLength(1);
	});
});

describe('the map while others are in the world', () => {
	// Regression: in a world with a piece, the whole map was drawn twice for each move of another person's pointer.
	it('is not drawn for their pointers, and is for a piece one of them carries', async () => {
		const world = testWorld();
		placePiece(world.session, {
			entityId: 'e_host',
			featureId: 'f_host',
			classId: 'army',
			name: 'The Host',
			at: { x: 0, y: 0 },
		});
		class Room {
			state = { connection: 'online', role: 'editor', synced: true, unsaved: false };
			others = $state.raw<Map<number, Presence>>(new Map());
			point() {}
			hold() {}
		}
		const room = new Room();
		await shown({ world: { ...world, room: room as unknown as RoomConnection } });
		const user = { id: 'u_maya', name: 'Maya' };
		const meets = async (of: (step: number) => Presence) => {
			for (let step = 1; step <= MOVES; step++) {
				room.others = new Map([[2, of(step)]]);
				await nextFrame();
			}
		};
		expect(await drawnBy(() => meets((x) => ({ user, pointer: { x: x * 9_000, y: 0 } })))).toBe(0);
		const carried = await drawnBy(() =>
			meets((x) => ({ user, holding: { id: 'e_host', x: x * 9_000, y: 0 } })),
		);
		expect(carried).toBeGreaterThan(0);
	});
});
