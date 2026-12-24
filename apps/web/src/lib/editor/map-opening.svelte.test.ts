// How a world's map appears: whole, in one frame, over its open sea (PLAN D124).
import '../../routes/layout.css';
import { paintPolity, placePiece, writeDetails } from '@map/doc';
import { FLAG_SYMBOL_GROUPS } from '@map/packs';
import { MapRenderer } from '@map/render-pixi';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { heldEngine, immediateEngine, testWorld } from '../testing/test-world';
import { shownScheme } from '../theme/scheme';
import { previewColors } from '../worlds/preview';
import { Editor } from './editor.svelte';
import { faces } from './faces';
import { symbolArt } from './flags';
import { pieceArt } from './piece-art';

vi.mock('./faces', { spy: true });
vi.mock('./flags', { spy: true });
vi.mock('./piece-art', { spy: true });

const LAND = { layer: 'surface', value: 'land' } as const;
const LAND_HALF_M = 400_000;
const CORRIDOR_M = 20_000;
const REALM = 'e_west';
const PARCHMENT = 'builtin:parchment';
const SYMBOL = FLAG_SYMBOL_GROUPS[0]?.symbols[0]?.id ?? '';
/** Frames enough for a map that is not waiting for anything to have appeared. */
const FRAMES_HELD = 20;

function square(half: number): Float64Array {
	return Float64Array.of(-half, -half, half, -half, half, half, -half, half);
}

/** A world with a realm whose flag bears a symbol, and a piece, its map derived and its canvas not yet drawn. */
async function flaggedWorld(): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	const { session } = editor.world;
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square(LAND_HALF_M)], CORRIDOR_M);
	paintPolity(session, {
		entityId: REALM,
		classId: 'realm',
		name: 'Westmark',
		color: 3,
		strokes: [{ id: 'op_west', shape: [square(LAND_HALF_M / 2)] }],
		now: 1,
	});
	writeDetails(session, {
		id: REALM,
		flag: {
			layout: 'plain',
			second: 'white',
			third: 'black',
			symbol: { id: SYMBOL, color: 'white', arrangement: 'one' },
		},
	});
	placePiece(session, {
		entityId: 'e_army',
		featureId: 'f_army',
		classId: 'army',
		name: 'Host',
		at: { x: LAND_HALF_M / 2, y: LAND_HALF_M / 2 },
	});
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
	// From afar, where flags stand over their realms' names.
	editor.view = { ...editor.view, magnification: 1 };
	return editor;
}

const host = () => page.getByRole('application', { name: 'Map canvas' }).element();
const isVisible = (element: Element | null) =>
	element !== null && getComputedStyle(element).visibility === 'visible';
const mapShows = () => isVisible(host().querySelector(':scope > canvas'));
const flagShows = () => isVisible(document.querySelector(`[data-overview-flag="${REALM}"] canvas`));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

type Part = 'renderer' | 'faces' | 'pieces' | 'symbols';

/** Holds back one thing the map is drawn with until told to let it through. */
async function holdBack(part: Part): Promise<() => void> {
	const { promise: gate, resolve: release } = Promise.withResolvers<void>();
	if (part === 'renderer') {
		const create = MapRenderer.create.bind(MapRenderer);
		const held = vi.spyOn(MapRenderer, 'create').mockImplementation(async (...given) => {
			await gate;
			return create(...given);
		});
		onTestFinished(() => held.mockRestore());
	} else if (part === 'faces') {
		const read = await faces('sans');
		vi.mocked(faces).mockReturnValue(gate.then(() => read));
	} else if (part === 'pieces') {
		const read = await pieceArt();
		vi.mocked(pieceArt).mockReturnValue(gate.then(() => read));
	} else {
		const read = await symbolArt();
		vi.mocked(symbolArt).mockReturnValue(gate.then(() => read));
	}
	return release;
}

afterEach(() => {
	for (const read of [faces, pieceArt, symbolArt]) vi.mocked(read).mockReset();
});

describe('a map that opens', () => {
	// Regression: flags stood alone on the open sea until the renderer drew the land under them, and
	// their symbols and the pieces came in after it.
	it.each<Part>(['renderer', 'faces', 'pieces', 'symbols'])(
		'appears in one frame with its flags, however late its %s',
		async (part) => {
			const editor = await flaggedWorld();
			const release = await holdBack(part);
			render(EditorPart, { component: CanvasPart, editor });
			for (let frame = 0; frame < FRAMES_HELD; frame++) {
				await nextFrame();
				expect([mapShows(), flagShows()]).toEqual([false, false]);
			}
			release();
			while (!mapShows()) {
				expect(flagShows()).toBe(false);
				await nextFrame();
			}
			expect(flagShows()).toBe(true);
		},
	);

	it.each([
		['faces', faces],
		['pieces', pieceArt],
		['symbols', symbolArt],
	] as const)('appears without its %s where they cannot be read', async (_, read) => {
		const editor = await flaggedWorld();
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => quiet.mockRestore());
		vi.mocked(read).mockRejectedValue(new Error('offline'));
		render(EditorPart, { component: CanvasPart, editor });
		await expect.poll(mapShows).toBe(true);
		expect(flagShows()).toBe(true);
	});

	it('stands on the open sea of its own style before its first map is derived', async () => {
		const { engine, hold } = heldEngine();
		hold();
		const editor = new Editor(testWorld(), engine);
		editor.setStyle(PARCHMENT);
		render(EditorPart, { component: CanvasPart, editor });
		const [red, green, blue] = previewColors(editor.style, shownScheme())[
			editor.style.terrain.water.deep
		];
		expect(editor.scene).toBeUndefined();
		expect(editor.style.id).toBe(PARCHMENT);
		expect(getComputedStyle(host()).backgroundColor).toBe(`rgb(${red}, ${green}, ${blue})`);
	});
});
