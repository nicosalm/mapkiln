// A bend put on a route without a drag (WCAG 2.2, 2.5.7): the button in the bar over a selected route.
import '../../routes/layout.css';
import { MAX_ROUTE_BENDS, setRouteBends } from '@map/doc';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { alongWay, type DrawnWay, roomiestOnWay } from './bends.svelte';
import { Editor } from './editor.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const WEST = { x: -200_000, y: 0 };
const EAST = { x: 200_000, y: 0 };
const MAGNIFICATION = 8;
/** How near its road's line a bend put on it lies, in meters: on the line, as the document rounds a point. */
const ON_THE_LINE_M = 10;

const square = ({ x, y }: Point, half: number) =>
	Float64Array.from([
		x - half,
		y - half,
		x + half,
		y - half,
		x + half,
		y + half,
		x - half,
		y + half,
	]);

async function derived(editor: Editor): Promise<void> {
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
}

/** A level land with one road across it, selected, on the canvas. */
async function shown(): Promise<{ editor: Editor; road: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'route';
	await derived(editor);
	editor.view = { ...editor.view, magnification: MAGNIFICATION };
	const [from, to] = [WEST, EAST].map((ground) => editor.pageOf(ground)) as [Point, Point];
	editor.beginRoute(from, true);
	editor.extendRoute([to], true);
	editor.endRoute(to, true);
	await derived(editor);
	const road = editor.routes[0]?.id;
	if (road === undefined) throw new Error('no road was drawn');
	editor.tool = 'select';
	editor.selectRoute(road);
	render(EditorPart, { component: CanvasPart, editor });
	return { editor, road };
}

const addBend = () => page.getByRole('button', { name: 'Add bend', exact: true });
const handles = () => [
	...document.querySelectorAll<HTMLElement>('button[data-slot="bend-handle"]'),
];
const viasOf = (editor: Editor, road: string) => editor.routes.find(({ id }) => id === road)?.vias;

function awayFrom(way: DrawnWay, at: Point): number {
	const line = way.flat();
	let least = Number.POSITIVE_INFINITY;
	for (let k = 0; k + 1 < line.length; k++) {
		const a = line[k] as Point;
		const b = line[k + 1] as Point;
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		const t =
			length > 0
				? Math.min(
						1,
						Math.max(0, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / length ** 2),
					)
				: 0;
		least = Math.min(least, Math.hypot(a.x + (b.x - a.x) * t - at.x, a.y + (b.y - a.y) * t - at.y));
	}
	return least;
}

describe('where a bend put on without pointing goes', () => {
	const LINE = [
		[
			{ x: 0, y: 0 },
			{ x: 60, y: 0 },
			{ x: 60, y: 40 },
		],
	];

	it('is the middle of a way that has no bend', () => {
		expect(roomiestOnWay(LINE, [])).toEqual({ x: 50, y: 0 });
	});

	it('is the middle of the longest stretch between the ends and the bends there are', () => {
		expect(roomiestOnWay(LINE, [{ x: 20, y: 0 }])).toEqual({ x: 60, y: 0 });
		expect(
			roomiestOnWay(LINE, [
				{ x: 60, y: 30 },
				{ x: 50, y: 0 },
			]),
		).toEqual({ x: 25, y: 0 });
	});

	it('is nowhere on a way of no length', () => {
		expect(roomiestOnWay([], [])).toBeUndefined();
		expect(roomiestOnWay([[{ x: 5, y: 5 }]], [])).toBeUndefined();
	});

	// Regression: the line was taken as unbroken, so a bend could land where the map draws no road.
	it('is on a stretch in sight, never between two', () => {
		const behindHills = [
			[
				{ x: 0, y: 0 },
				{ x: 30, y: 0 },
			],
			[
				{ x: 90, y: 0 },
				{ x: 140, y: 0 },
			],
		];
		expect(roomiestOnWay(behindHills, [])).toEqual({ x: 100, y: 0 });
	});
});

describe('the bar’s button for a bend', () => {
	it('puts a bend on the selected road’s line with no drag, as one undo step, and gives its handle the keyboard', async () => {
		const { editor, road } = await shown();
		const way = editor.selectedWay;
		await addBend().click();
		const [bend] = editor.bends.bends;
		expect(editor.bends.bends).toHaveLength(1);
		expect(awayFrom(way, bend as Point)).toBeLessThan(ON_THE_LINE_M);
		await expect.poll(() => handles()[0]).toBe(document.activeElement);

		await userEvent.keyboard('{ArrowUp}');
		expect(editor.bends.bends[0]?.y).toBeLessThan(bend?.y ?? 0);
		editor.undo();
		editor.undo();
		expect(viasOf(editor, road)).toBeUndefined();
	});

	it('puts each further bend on the longest stretch left, in its place along the road', async () => {
		const { editor } = await shown();
		await addBend().click();
		await derived(editor);
		await addBend().click();
		await derived(editor);
		await addBend().click();
		const way = editor.selectedWay;
		const alongs = editor.bends.bends.map((bend) => alongWay(way, bend));
		expect(alongs).toHaveLength(3);
		expect(alongs).toEqual([...alongs].sort((a, b) => a - b));
		await expect.poll(() => document.activeElement?.getAttribute('data-slot')).toBe('bend-handle');
	});

	it('says why it adds none once the road has as many bends as a route takes', async () => {
		const { editor, road } = await shown();
		const step = (EAST.x - WEST.x) / (MAX_ROUTE_BENDS + 1);
		setRouteBends(editor.world.session, {
			featureId: road,
			vias: Float64Array.from(
				Array.from({ length: MAX_ROUTE_BENDS }, (_, k) => [WEST.x + step * (k + 1), 0]).flat(),
			),
		});
		await expect.element(addBend()).toHaveAttribute('aria-disabled', 'true');
		// It takes the keyboard all the same, and says why there.
		(addBend().element() as HTMLElement).focus();
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent)
			.toContain(`A route can have up to ${MAX_ROUTE_BENDS} bends.`);
		await userEvent.keyboard('{Enter}');
		expect(editor.bends.bends).toHaveLength(MAX_ROUTE_BENDS);
	});

	it('has no accessibility violations, with a bend just put on', async () => {
		await shown();
		await addBend().click();
		await expect.poll(() => handles()).toHaveLength(1);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
