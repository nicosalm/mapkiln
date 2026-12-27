// The rows over the top of the map keep clear of an open panel (PLAN D157).
import '../../routes/layout.css';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import ToolOptions from './tool-options.svelte';

const HEIGHT_PX = 700;
/** About what a docked panel covers. */
const PANEL_PX = 300;
const DEFAULT_VIEWPORT = { widthPx: 1_280, heightPx: 800 };

const optionEdges = () =>
	page
		.getByRole('radio')
		.elements()
		.map((option) => option.getBoundingClientRect());

describe('a tool’s options beside an open panel', () => {
	afterEach(() => page.viewport(DEFAULT_VIEWPORT.widthPx, DEFAULT_VIEWPORT.heightPx));

	// Regression: the options stayed in the middle of the canvas, so the last ones lay under the panel.
	it.each([1_024, 768])('are all in reach on a canvas %i px wide', async (widthPx) => {
		await page.viewport(widthPx, HEIGHT_PX);
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'piece';
		render(EditorPart, { component: ToolOptions, editor });
		editor.resize({ widthPx, heightPx: HEIGHT_PX, coveredPx: PANEL_PX });
		await expect
			.poll(() => Math.max(...optionEdges().map((edge) => edge.right)))
			.toBeLessThanOrEqual(widthPx - PANEL_PX);
		await expect
			.poll(() => Math.min(...optionEdges().map((edge) => edge.left)))
			.toBeGreaterThanOrEqual(0);
	});

	it('stay in the middle of the canvas while no panel is open', async () => {
		await page.viewport(DEFAULT_VIEWPORT.widthPx, HEIGHT_PX);
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'piece';
		render(EditorPart, { component: ToolOptions, editor });
		editor.resize({ widthPx: DEFAULT_VIEWPORT.widthPx, heightPx: HEIGHT_PX });
		const middle = () => {
			const edges = optionEdges();
			return ((edges[0]?.left ?? 0) + (edges.at(-1)?.right ?? 0)) / 2;
		};
		await expect.poll(middle).toBeCloseTo(DEFAULT_VIEWPORT.widthPx / 2, 0);
	});
});
