// Pieces in the editor (PLAN D161), from the tool to the undo step, by pointer, by keyboard and in
// another person's hand.
import '../../routes/layout.css';
import { paintPolity, removeEntity } from '@map/doc';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { CLICK_SLOP_PX } from './config';
import { Editor } from './editor.svelte';
import { stepWords } from './history-words';
import { toolById, toolsOf } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const PIECE_TOOL = toolById('piece');
const LAND_HALF_M = 400_000;
const HERE = { x: 40_000, y: -60_000 };
const THERE = { x: -120_000, y: 90_000 };
const BEYOND_THE_WORLD = { x: 5_000_000, y: 0 };

function square(half: number, { x, y }: Point = { x: 0, y: 0 }): Float64Array {
	return Float64Array.of(
		x - half,
		y - half,
		x + half,
		y - half,
		x + half,
		y + half,
		x - half,
		y + half,
	);
}
const derived = (editor: Editor) => expect.poll(() => editor.sceneRevision).toBe(editor.revision);

async function world(room?: Partial<RoomConnection>): Promise<Editor> {
	const open = testWorld();
	const editor = new Editor(
		room ? { ...open, room: room as RoomConnection } : open,
		immediateEngine,
	);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square(LAND_HALF_M)], 20_000);
	paintPolity(editor.world.session, {
		entityId: 'e_west',
		classId: 'realm',
		name: 'Westmark',
		color: 3,
		strokes: [{ id: 'op_west', shape: [square(LAND_HALF_M / 2)] }],
		now: 1,
	});
	editor.tool = 'piece';
	await derived(editor);
	return editor;
}

async function put(editor: Editor, at: Point, name: string, option = 0): Promise<string> {
	editor.chooseToolOption(PIECE_TOOL, option);
	editor.putPieceAt(editor.pageOf(at));
	editor.commitName(name);
	await derived(editor);
	const id = editor.selectedId;
	if (!id) throw new Error(`Nothing was named ${name}`);
	return id;
}
const recordOf = (editor: Editor, id: string) =>
	editor.pieceRecords.find((piece) => piece.id === id);

describe('the Piece tool', () => {
	it('belongs to Places, under a key of its own, and offers what the pack has', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(toolsOf('places', editor.content)).toContain(PIECE_TOOL);
		expect(toolsOf('view', editor.content)).not.toContain(PIECE_TOOL);
		expect(editor.toolOptions(PIECE_TOOL).map(({ label }) => label)).toEqual([
			'Traveler',
			'Party',
			'Leader',
			'Army',
			'Fleet',
			'Enemy',
			'Monster',
		]);
	});

	it('puts a piece down for its name, one undo step, and says so in the history', async () => {
		const editor = await world();
		const id = await put(editor, HERE, 'Second Host', 3);
		expect(recordOf(editor, id)).toMatchObject({ classId: 'army', ...HERE });
		expect(editor.scene?.pieces).toHaveLength(1);
		const step = editor.history.steps.at(-1);
		expect(step && stepWords(step, editor.content)).toBe('Added Second Host');
		editor.undo();
		expect(editor.pieceRecords).toEqual([]);
	});

	it('makes nothing of a piece given no name, and takes another class while one waits', async () => {
		const editor = await world();
		editor.putPieceAt(editor.pageOf(HERE));
		editor.chooseToolOption(PIECE_TOOL, 6);
		expect(editor.pieces.held[0]?.item.shape).toBe('dragon');
		editor.commitName('  ');
		expect(editor.naming).toBeDefined();
		editor.cancelNaming();
		expect([editor.pieceRecords, editor.pieces.held]).toEqual([[], []]);
	});

	it('puts none beyond the world, and none where the world is only viewed', async () => {
		const editor = await world();
		editor.putPieceAt(BEYOND_THE_WORLD);
		expect(editor.naming).toBeUndefined();
		editor.stage = 'view';
		editor.putPieceAt(editor.pageOf(HERE));
		expect(editor.naming).toBeUndefined();
	});

	it('puts one down for the selected realm, in its color, and the next for the same realm', async () => {
		const editor = await world();
		editor.select('e_west');
		const first = await put(editor, HERE, 'First');
		const second = await put(editor, THERE, 'Second');
		for (const id of [first, second]) {
			expect(editor.allegianceOf(id)?.id).toBe('e_west');
			const drawn = editor.scene?.pieces?.find(({ provenance }) => provenance[0] === id);
			expect(drawn?.color).toBe('realm-3');
		}
		editor.select(undefined);
		expect(editor.allegianceOf(await put(editor, { x: 0, y: 200_000 }, 'Third'))).toBeUndefined();
	});

	it('leaves a piece whose realm is removed standing, white as every piece is', async () => {
		const editor = await world();
		editor.select('e_west');
		const id = await put(editor, HERE, 'First', 6);
		removeEntity(editor.world.session, 'e_west');
		await derived(editor);
		expect(recordOf(editor, id)).toMatchObject(HERE);
		expect(editor.scene?.pieces?.[0]?.color).toBe('piece-light');
	});
});

describe('carrying a piece', () => {
	it('moves it where it is put down as one undo step, drawn there before the map catches up', async () => {
		const editor = await world();
		const id = await put(editor, HERE, 'Host');
		const steps = editor.history.steps.length;
		expect(editor.pickUpPiece(id)).toBe(true);
		for (let i = 1; i <= 5; i++)
			editor.pieces.carry(editor.pageOf({ x: HERE.x - i * 1_000, y: HERE.y }));
		editor.pieces.carry(editor.pageOf(THERE));
		expect(recordOf(editor, id)).toMatchObject(HERE);
		editor.pieces.putDown();
		expect(editor.history.steps.length).toBe(steps + 1);
		const moved = recordOf(editor, id);
		expect(moved?.x).toBeCloseTo(THERE.x, -2);
		const page = editor.pageOf(moved ?? THERE);
		expect(editor.pieces.held[0]).toMatchObject(page);
		await derived(editor);
		expect(editor.pieces.held).toEqual([]);
	});

	it('goes back where it stood when let go, or put down beyond the world', async () => {
		const editor = await world();
		const id = await put(editor, HERE, 'Host');
		const steps = editor.history.steps.length;
		editor.pickUpPiece(id);
		editor.pieces.carry(editor.pageOf(THERE));
		expect(editor.escape()).toBe(true);
		editor.pickUpPiece(id);
		editor.pieces.carry(BEYOND_THE_WORLD);
		editor.pieces.putDown();
		expect(recordOf(editor, id)).toMatchObject(HERE);
		expect(editor.history.steps.length).toBe(steps);
	});

	it('is let go when it is removed by someone else meanwhile, or the stage is left', async () => {
		const editor = await world();
		const id = await put(editor, HERE, 'Host');
		editor.pickUpPiece(id);
		editor.stage = 'terrain';
		expect(editor.pieces.carriedId).toBeUndefined();
		editor.tool = 'piece';
		editor.pickUpPiece(id);
		removeEntity(editor.world.session, id);
		expect(editor.pieces.carriedId).toBeUndefined();
		editor.pieces.putDown();
		expect(editor.pieceRecords).toEqual([]);
	});

	it('is told to the others, and theirs is shown in their hand', async () => {
		const told: unknown[] = [];
		const others = new Map<number, Presence>();
		const room = { others, hold: (holding: unknown) => told.push(holding), point: () => {} };
		const editor = await world(room as unknown as Partial<RoomConnection>);
		const id = await put(editor, HERE, 'Host');
		editor.pickUpPiece(id);
		editor.pieces.carry(editor.pageOf(THERE));
		editor.pieces.putDown();
		expect(told).toHaveLength(3);
		expect(told[1]).toMatchObject({ id });
		expect(told[2]).toBeUndefined();
	});
});

/** The canvas with a piece on it, Select in hand. */
async function canvas() {
	const editor = await world();
	const id = await put(editor, HERE, 'Host');
	editor.select(undefined);
	editor.tool = 'select';
	await render(EditorPart, { component: CanvasPart, editor });
	const host = page.getByRole('application', { name: 'Map canvas' }).element() as HTMLElement;
	await expect.poll(() => editor.viewport.widthPx).toBe(host.clientWidth);
	const at = (ground: Point) => {
		const { left, top } = host.getBoundingClientRect();
		const screen = editor.screenOf(ground);
		return { clientX: left + screen.x, clientY: top + screen.y };
	};
	const fire = (type: string, ground: Point, by: Point = { x: 0, y: 0 }) => {
		const { clientX, clientY } = at(ground);
		const target = host.querySelector('canvas') ?? host;
		target.dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				pointerId: 1,
				button: 0,
				clientX: clientX + by.x,
				clientY: clientY + by.y,
			}),
		);
	};
	return { editor, id, host, fire };
}

describe('a piece on the canvas', () => {
	it('is picked up by a drag and not by a click, keeping where on it it was taken hold of', async () => {
		const { editor, id, host, fire } = await canvas();
		// Taken by its head, above its foot.
		const grip = { x: 2, y: -14 };
		fire('pointermove', HERE, grip);
		await expect.poll(() => host.style.cursor).toBe('grab');
		fire('pointerdown', HERE, grip);
		fire('pointermove', HERE, { x: grip.x + CLICK_SLOP_PX / 2, y: grip.y });
		expect(editor.pieces.carriedId).toBeUndefined();
		fire('pointermove', THERE, grip);
		expect(editor.pieces.carriedId).toBe(id);
		await expect.poll(() => host.style.cursor).toBe('grabbing');
		fire('pointerup', THERE, grip);
		const moved = recordOf(editor, id);
		const slackM = 2 / editor.pixelsPerMeter;
		expect(Math.abs((moved?.x ?? 0) - THERE.x)).toBeLessThan(slackM);
		expect(Math.abs((moved?.y ?? 0) - THERE.y)).toBeLessThan(slackM);
	});

	it('is selected by a click, with its name’s bar over it, and removed by Delete', async () => {
		const { editor, id, host, fire } = await canvas();
		fire('pointerdown', HERE);
		fire('pointerup', HERE);
		await expect.poll(() => editor.selectedId).toBe(id);
		expect(editor.barName?.id).toBe(id);
		await expect.element(page.getByRole('button', { name: 'Hide name' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Larger name' })).not.toBeInTheDocument();
		expect(editor.outlines.some(({ rings, chosen }) => chosen && rings.length === 1)).toBe(true);
		host.focus();
		await userEvent.keyboard('{Delete}');
		expect(editor.pieceRecords).toEqual([]);
	});

	it('is changed to another type from its bar, by its button or its key, as one undo step', async () => {
		const { editor, id } = await canvas();
		editor.select(id);
		const steps = editor.history.steps.length;
		await page.getByRole('button', { name: 'Change type' }).click();
		await expect.element(page.getByRole('menuitemradio', { name: 'Traveler' })).toBeChecked();
		await page.getByRole('menuitemradio', { name: 'Fleet' }).click();
		expect(recordOf(editor, id)?.classId).toBe('fleet');
		expect(editor.history.steps.length).toBe(steps + 1);
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		editor.changeBarType();
		await page.getByRole('menuitemradio', { name: 'Monster' }).click();
		expect(recordOf(editor, id)).toMatchObject({ classId: 'dragon', ...HERE });
	});

	it('takes the color its realm is given from the realm’s own bar, as one undo step', async () => {
		const { editor, id } = await canvas();
		editor.colorPiece(id, { realm: 'e_west' });
		editor.select('e_west');
		const steps = editor.history.steps.length;
		await page.getByRole('button', { name: 'Color', exact: true }).click();
		await expect.element(page.getByRole('menuitemradio', { name: 'Violet' })).toBeChecked();
		await page.getByRole('menuitemradio', { name: 'Teal' }).click();
		expect(editor.polities[0]?.color).toBe(4);
		expect(editor.allegianceOf(id)?.color).toBe(4);
		expect(editor.history.steps.length).toBe(steps + 1);
	});

	it('takes a realm’s color from its bar by joining the realm, and white or black by leaving it', async () => {
		const { editor, id } = await canvas();
		editor.select(id);
		const steps = editor.history.steps.length;
		const pick = async (name: string) => {
			await page.getByRole('button', { name: 'Color', exact: true }).click();
			await page.getByRole('menuitemradio', { name }).click();
		};
		await pick('Westmark');
		expect(editor.allegianceOf(id)?.id).toBe('e_west');
		await pick('Black');
		expect([editor.allegianceOf(id), recordOf(editor, id)?.tone]).toEqual([undefined, 'dark']);
		expect(editor.history.steps.length).toBe(steps + 2);
		await page.getByRole('button', { name: 'Color', exact: true }).click();
		await expect.element(page.getByRole('menuitemradio', { name: 'Black' })).toBeChecked();
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await userEvent.keyboard('{Escape}');
		editor.undo();
		expect(editor.allegianceOf(id)?.id).toBe('e_west');
	});

	it('is carried by the keyboard: Enter picks up the selected piece, the arrows carry it, Enter puts it down', async () => {
		const { editor, id, host } = await canvas();
		editor.select(id);
		host.focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.pieces.carriedId).toBe(id);
		await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
		await userEvent.keyboard('{Enter}');
		expect(editor.pieces.carriedId).toBeUndefined();
		expect(recordOf(editor, id)?.x).toBeGreaterThan(HERE.x);
		expect(recordOf(editor, id)?.y).toBeCloseTo(HERE.y, -4);
		await derived(editor);
		// The keyboard's pointer is still on it; once it is elsewhere, Enter means what is there.
		await userEvent.keyboard('{Enter}');
		expect(editor.pieces.carriedId).toBe(id);
		await userEvent.keyboard('{Escape}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{Enter}');
		expect(editor.pieces.carriedId).toBeUndefined();
	});
});
