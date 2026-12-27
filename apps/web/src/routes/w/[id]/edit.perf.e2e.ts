// What an edit costs in the browser, from the pointer's release to the frame that shows it, on
// the two worlds the engine's own timings are taken on (PLAN §2; `pnpm --filter @map/engine
// perf`): how long the engine's worker took to derive it, stage by stage, how long the page
// took before and after, and the longest the page went without a frame meanwhile. On demand:
// `PERF=1 pnpm --filter web test:e2e edit.perf`. Reported, not asserted: it depends on the
// machine.
//
// Frames come as a display gives them, sixty a second: an edit shows in the first frame after
// its scene is set, so up to a frame of what is reported is the wait for that frame.
import {
	heavyReferenceWorld,
	TIMED_APART_M,
	TIMED_ROAD,
	TIMED_STROKES,
	type TimedWorld,
	typicalWorld,
} from '@map/engine/fixtures';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { WORLD } from '../../../lib/editor/config';
import { pixelsPerMeter, type Viewport, viewOf, worldToScreen } from '../../../lib/editor/view';
import { fitWorld } from '../../../lib/testing/fit-world';
import { worldFile } from '../../../lib/testing/world-files';

/** A 16-inch laptop's default scaled resolution, at two device pixels to each. */
const SCREEN = { width: 1728, height: 1117, deviceScaleFactor: 2 };
/** Timings vary from one edit to the next: each edit is timed this many times, and its medians given. */
const REPEATS = 5;
/** The pointer moves a stroke is drawn in. */
const STROKE_MOVES = 24;
/** A first open of the heavy world takes several seconds; an edit on it, one or two. */
const OPEN_TIMEOUT_MS = 300_000;
const TENTHS = 10;
/** A stage that took less than this is left out of what is reported. */
const STAGE_WORTH_MS = 3;
/** The brush has fewer sizes than this, from its smallest to its largest. */
const BRUSH_SIZES_AT_MOST = 32;

/** The keys that take up the tool an edit is made with, and its first option. */
const TOOL_KEYS: Record<string, readonly string[]> = {
	'land stroke': ['b'],
	'mountain stroke': ['t', '1'],
	'forest stroke': ['f', '1'],
	'road drawn': ['d', '1'],
	'piece moved': ['v'],
};
const ROAD = 'road drawn';
const PIECE = 'piece moved';
/** The edits made in Places, where the Outline is open beside the map. */
const BESIDE_OUTLINE: ReadonlySet<string> = new Set([ROAD, PIECE]);
/** How far a piece is carried: out of the group it was put down in. */
const CARRIED_M = 150_000;

test.skip(!process.env.PERF, 'performance run only');
test.use({
	viewport: { width: SCREEN.width, height: SCREEN.height },
	deviceScaleFactor: SCREEN.deviceScaleFactor,
	launchOptions: { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] },
});

/** One derive asked of the engine's worker, by the page's clock. */
interface Derive {
	/** When the page began to post the world, and when it had: posting copies it. */
	asked: number;
	posted: number;
	/** When the answer came, and when the page had read it: reading copies the scene in. */
	answered: number;
	read: number;
	/** How long the worker took over each stage of the derive, by its own clock. */
	stageMs: Record<string, number>;
}

/** An answer of the engine's worker, as it crosses to the page. */
interface Answer {
	id?: string;
	value?: { stats?: { stageMs?: Record<string, number> } };
}

/** What the page records of one edit, by its own clock. */
interface EditTimes {
	released: number;
	/** The derives asked from the release until the map showed the edit. */
	derives: Derive[];
	/** When the page had the scene of the edit set, and when the frame that shows it had been drawn. */
	set: number;
	shown: number;
	/** The longest the page went from one frame to the next meanwhile. */
	longestFrameMs: number;
}

interface Probe {
	draws: number;
	derives: Derive[];
	/** Times the edit the pointer's next release makes: asked for before the gesture. */
	arm(): void;
	timed?: Promise<EditTimes>;
}

/** Runs in the page before the app does: counts drawings, and times what is asked of the engine. */
function installProbe(): void {
	const waiting = new Map<string, Derive>();
	const probe: Probe = {
		draws: 0,
		derives: [],
		arm() {
			const host = document.querySelector<HTMLElement>('[aria-label="Map canvas"]');
			if (!host) throw new Error('no map canvas');
			const before = Number(host.dataset.revision);
			probe.timed = new Promise((resolve) => {
				const release = () => {
					const released = performance.now();
					const asked = probe.derives.length;
					let set = 0;
					let drawsThen = 0;
					let lastFrame = released;
					let longestFrameMs = 0;
					const seen = new MutationObserver(() => {
						const revision = Number(host.dataset.revision);
						if (revision === before || Number(host.dataset.sceneRevision) !== revision) return;
						set = performance.now();
						drawsThen = probe.draws;
						seen.disconnect();
					});
					seen.observe(host, { attributes: true, attributeFilter: ['data-scene-revision'] });
					// A task posted from a frame runs once that frame's drawing is done.
					const afterFrame = new MessageChannel();
					const frame = () => {
						const now = performance.now();
						longestFrameMs = Math.max(longestFrameMs, now - lastFrame);
						lastFrame = now;
						afterFrame.port2.postMessage(0);
					};
					afterFrame.port1.onmessage = () => {
						if (set === 0 || probe.draws === drawsThen) {
							requestAnimationFrame(frame);
							return;
						}
						resolve({
							released,
							derives: probe.derives.slice(asked).filter(({ read }) => read <= set),
							set,
							shown: performance.now(),
							longestFrameMs,
						});
					};
					requestAnimationFrame(frame);
				};
				window.addEventListener('pointerup', release, { capture: true, once: true });
			});
		},
	};
	(window as unknown as { editProbe: Probe }).editProbe = probe;
	const gl = WebGL2RenderingContext.prototype;
	const drawElements = gl.drawElements;
	gl.drawElements = function (...args) {
		probe.draws += 1;
		return drawElements.apply(this, args);
	};
	// A worker hears its answers here first: this listener is added as the worker is made, before
	// any of the app's.
	window.Worker = class extends Worker {
		constructor(...args: ConstructorParameters<typeof Worker>) {
			super(...args);
			this.addEventListener('message', (event: MessageEvent<Answer | null>) => {
				const answered = performance.now();
				// An answer is copied in when it is first read.
				const id = event.data?.id;
				const derive = id === undefined ? undefined : waiting.get(id);
				if (id === undefined || !derive) return;
				waiting.delete(id);
				const stageMs = event.data?.value?.stats?.stageMs ?? {};
				probe.derives.push({ ...derive, answered, read: performance.now(), stageMs });
			});
		}
	};
	const post = Worker.prototype.postMessage;
	Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
		const [message] = args as [{ id?: string; type?: string; path?: string[] } | null];
		const asked = performance.now();
		post.apply(this, args as Parameters<Worker['postMessage']>);
		if (message?.id !== undefined && message.type === 'APPLY' && message.path?.at(-1) === 'derive')
			waiting.set(message.id, {
				asked,
				posted: performance.now(),
				answered: 0,
				read: 0,
				stageMs: {},
			});
	} as Worker['postMessage'];
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return Math.round((sorted[Math.floor(sorted.length / 2)] ?? 0) * TENTHS) / TENTHS;
}

/** How long the worker took to derive, of the derives an edit asked for. */
function derivedMs(derives: readonly Derive[]): number {
	return derives.reduce(
		(ms, { stageMs }) => ms + Object.values(stageMs).reduce((sum, took) => sum + took, 0),
		0,
	);
}

/** Where the canvas is on the page, and its viewport as the editor has it. */
interface Sheet {
	x: number;
	y: number;
	viewport: Viewport;
}

/** The canvas while an edit is made: beside the Outline, the map is fitted into what that leaves clear. */
async function sheetOf(page: Page, canvas: Locator, edit: string): Promise<Sheet> {
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const viewport = { widthPx: box.width, heightPx: box.height };
	if (!BESIDE_OUTLINE.has(edit)) return { ...box, viewport };
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline).toBeVisible();
	const panel = await outline.boundingBox();
	const coveredPx = panel ? box.x + box.width - panel.x : 0;
	return { ...box, viewport: { ...viewport, coveredPx } };
}

/** Where a point of the world is on the page once the whole world is fitted to the canvas. */
function onPage({ x: left, y: top, viewport }: Sheet, x: number, y: number) {
	const at = worldToScreen({ x, y }, viewOf(WORLD, WORLD, viewport), WORLD, viewport);
	return { x: left + at.x, y: top + at.y };
}

/** Waits for the engine's answer to the latest change: the map shows the world as it stands. */
async function caughtUp(canvas: Locator): Promise<void> {
	await expect(async () => {
		const revision = await canvas.getAttribute('data-revision');
		expect(await canvas.getAttribute('data-scene-revision')).toBe(revision);
	}).toPass({ timeout: OPEN_TIMEOUT_MS });
}

/**
 * Sets the brush to a size near a width, by its keys: it steps toward the width for as long as
 * that brings it nearer.
 */
async function sizeBrush(page: Page, widthPx: number): Promise<void> {
	const readout = page.locator('[data-slot="brush-size"]');
	const size = async () => {
		const [, px] = /Brush size\s*(\d+)\s*px/.exec((await readout.textContent()) ?? '') ?? [];
		if (px === undefined) throw new Error('no brush size is shown');
		return Number(px);
	};
	let now = await size();
	for (let step = 0; step < BRUSH_SIZES_AT_MOST; step++) {
		const grows = now < widthPx;
		await page.keyboard.press(grows ? ']' : '[');
		const stepped = await size();
		if (Math.abs(stepped - widthPx) >= Math.abs(now - widthPx)) {
			if (stepped !== now) await page.keyboard.press(grows ? '[' : ']');
			return;
		}
		now = stepped;
	}
}

/**
 * Draws with the tool in hand from one point of the page to another, and lets go. Drawn `free`,
 * with Alt held, a road ends where it is let go and holds on to no settlement there.
 */
async function draw(
	page: Page,
	from: { x: number; y: number },
	to: { x: number; y: number },
	free: boolean,
) {
	if (free) await page.keyboard.down('Alt');
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	for (let move = 1; move <= STROKE_MOVES; move++) {
		const along = move / STROKE_MOVES;
		await page.mouse.move(from.x + (to.x - from.x) * along, from.y + (to.y - from.y) * along);
	}
	await page.mouse.up();
	if (free) await page.keyboard.up('Alt');
}

/**
 * An edit as the engine's timings make it: where it starts, where it runs to, how wide its
 * brush is where it has one, and how far from the first of its kind the timed one is made.
 */
interface Gesture {
	edit: string;
	from: readonly [number, number];
	along: readonly [number, number];
	widthM?: number;
	apart: readonly [number, number];
}

function gesturesOn({ spots, pieces }: TimedWorld): Gesture[] {
	const [first, second] = pieces;
	if (!first || !second) throw new Error('the world has too few pieces');
	return [
		// Strokes run south, side by side.
		...TIMED_STROKES.map(({ edit, at, lengthM, widthM }) => ({
			edit,
			from: spots[at],
			along: [0, lengthM] as const,
			widthM,
			apart: [TIMED_APART_M, 0] as const,
		})),
		// Roads run east, one south of the other. A route's brush reaches as far to either side as
		// the route may run from its stroke.
		{
			edit: ROAD,
			from: spots.inland,
			along: [TIMED_ROAD.lengthM, 0] as const,
			widthM: TIMED_ROAD.corridorM * 2,
			apart: [0, TIMED_APART_M] as const,
		},
		{
			edit: PIECE,
			from: [first.x, first.y],
			along: [CARRIED_M, 0],
			apart: [second.x - first.x, second.y - first.y],
		},
	];
}

async function timeEdits(page: Page, world: TimedWorld, file: string) {
	await page.addInitScript(installProbe);
	await page.goto('/worlds');
	await page.getByLabel('Import a world file').setInputFiles(file);
	const opened = Date.now();
	await page.getByRole('listitem').filter({ hasText: world.world }).getByRole('link').click();
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0', {
		timeout: OPEN_TIMEOUT_MS,
	});
	const firstOpenMs = Date.now() - opened;

	const rows = [];
	for (const { edit, from, along, widthM, apart } of gesturesOn(world)) {
		for (const key of TOOL_KEYS[edit] ?? []) await page.keyboard.press(key);
		const sheet = await sheetOf(page, canvas, edit);
		await fitWorld(page);
		if (widthM !== undefined) {
			const { viewport } = sheet;
			const scale = pixelsPerMeter(viewOf(WORLD, WORLD, viewport), WORLD, viewport);
			await sizeBrush(page, widthM * scale);
		}
		const made = async ([aside, south]: readonly [number, number]) => {
			const [x, y] = [from[0] + aside, from[1] + south];
			const to = onPage(sheet, x + along[0], y + along[1]);
			await draw(page, onPage(sheet, x, y), to, edit === ROAD);
		};
		// The first of each kind warms up; the second, made again and again, is timed.
		await made([0, 0]);
		await caughtUp(canvas);
		const times: EditTimes[] = [];
		for (let repeat = 0; repeat < REPEATS; repeat++) {
			await page.evaluate(() => (window as unknown as { editProbe: Probe }).editProbe.arm());
			await made(apart);
			const timed = await page.evaluate(
				() => (window as unknown as { editProbe: Probe }).editProbe.timed,
			);
			if (!timed) throw new Error('no edit was timed');
			times.push(timed);
			await page.keyboard.press('ControlOrMeta+z');
			await caughtUp(canvas);
		}
		await page.keyboard.press('ControlOrMeta+z');
		await caughtUp(canvas);
		const each = (read: (times: EditTimes) => number) => median(times.map(read));
		const stages = new Set(
			times.flatMap(({ derives }) => derives.flatMap((d) => Object.keys(d.stageMs))),
		);
		rows.push({
			edit,
			shownMs: each(({ released, shown }) => shown - released),
			askMs: each(({ released, derives }) => (derives[0]?.asked ?? released) - released),
			postMs: each(({ derives }) => derives.reduce((ms, d) => ms + d.posted - d.asked, 0)),
			deriveMs: each(({ derives }) => derivedMs(derives)),
			// The rest of the way there and back: the worker's copies, and the answer waiting for
			// a page that is busy.
			waitMs: each(
				({ derives }) =>
					derives.reduce((ms, d) => ms + d.answered - d.posted, 0) - derivedMs(derives),
			),
			readMs: each(({ derives }) => derives.reduce((ms, d) => ms + d.read - d.answered, 0)),
			setMs: each(({ set, derives }) => set - (derives.at(-1)?.read ?? set)),
			frameMs: each(({ set, shown }) => shown - set),
			longestFrameMs: each(({ longestFrameMs }) => longestFrameMs),
			derives: each(({ derives }) => derives.length),
			stageMs: Object.fromEntries(
				[...stages]
					.map(
						(stage) =>
							[
								stage,
								Math.round(
									each(({ derives }) => derives.reduce((ms, d) => ms + (d.stageMs[stage] ?? 0), 0)),
								),
							] as const,
					)
					.filter(([, ms]) => ms >= STAGE_WORTH_MS),
			),
		});
	}
	return { world: world.world, firstOpenMs, rows };
}

for (const world of [typicalWorld, heavyReferenceWorld]) {
	test(`shows an edit of the ${world().world} world within its budget`, async ({
		page,
	}, testInfo) => {
		test.setTimeout(OPEN_TIMEOUT_MS * 2);
		const timed = world();
		const file = testInfo.outputPath('timed.world');
		const { writeFile } = await import('node:fs/promises');
		await writeFile(file, worldFile(timed.world, timed));
		const reading = await timeEdits(page, timed, file);
		console.log(JSON.stringify({ canvas: SCREEN, ...reading }));
		expect(reading.rows).toHaveLength(Object.keys(TOOL_KEYS).length);
	});
}
