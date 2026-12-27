// What a frame costs on the heavy reference world, at each magnification, on a canvas the size
// of a laptop's own screen (PLAN §2: 60 fps while magnifying), with the draw calls and
// triangles that go into it. On demand:
// `PERF=1 pnpm --filter web test:e2e magnify`. Reported, not asserted: it depends on the GPU.
//
// The frame rate cap is off, so the time per drawing is the GPU's real cost, not the display's
// refresh interval: under the cap every reading is 16.7 ms, or noise from whatever else is
// using the GPU.
import {
	createSession,
	createWorldDoc,
	drawRoute,
	exportWorldFile,
	paintPolity,
	paintStroke,
	placePoint,
} from '@map/doc';
import {
	gridRealms,
	heavyWorld,
	scatteredPieces,
	scatteredPoints,
	scatteredRoutes,
} from '@map/engine/fixtures';
import { expect, test } from '@playwright/test';
import { fitWorld } from '../../../lib/testing/fit-world';
import { flyFlag, standPiece } from '../../../lib/testing/world-files';
import { NEW_WORLD_INIT } from '../../../lib/worlds/worlds';

const STROKES = 1_000;
/** Realms in a grid across the continent: their bands and borders are in every frame. */
const REALM_COLUMNS = 4;
const REALM_ROWS = 3;
/** As many settlements as the heavy reference world is to hold (PLAN D39): their marks and their names are in every frame. */
const SETTLEMENTS = 1_500;
/** As many routes as it is to hold, a quarter of them joined to another: their lines are in every frame. */
const ROUTES = 1_000;
/** As many pieces as it is to hold: from afar all of them are in every frame, and every realm's flag. */
const PIECES = 200;
/** A 16-inch laptop's default scaled resolution, at two device pixels to each. */
const SCREEN = { width: 1728, height: 1117, deviceScaleFactor: 2 };
const MAGNIFICATIONS = [1, 2, 4, 16];
const MEASURED_FRAMES = 240;
/** Drawings let go by before measuring, so shaders and textures are all in place. */
const WARM_UP_FRAMES = 30;
const IDLE_MS = 1_000;
/** The view pans in a circle, this many pixels a step and this many steps a turn. */
const PAN_RADIUS_PX = 4;
const PAN_FRAMES_PER_TURN = 120;
/** Matches the editor's wheel zoom: a wheel delta of d zooms by exp(-d * this). */
const WHEEL_ZOOM_SENSITIVITY = 0.004;
const PERCENTILE_95 = 0.95;
const CORNERS_PER_TRIANGLE = 3;

test.skip(!process.env.PERF, 'performance run only');
test.use({
	viewport: { width: SCREEN.width, height: SCREEN.height },
	deviceScaleFactor: SCREEN.deviceScaleFactor,
	launchOptions: {
		args: [
			'--enable-gpu',
			'--use-angle=metal',
			'--ignore-gpu-blocklist',
			'--disable-gpu-vsync',
			'--disable-frame-rate-limit',
		],
	},
});

interface Reading {
	idleDraws: number;
	/** Time from one drawing to the next while the view moves every frame. */
	intervals: number[];
	draws: number;
	/** Corners named by the draw calls: three to a triangle. */
	corners: number;
}

test('draws the heavy world within the frame budget at every magnification', async ({
	page,
}, testInfo) => {
	test.setTimeout(600_000);
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'perf');
	const { surface, relief, cover } = heavyWorld(STROKES);
	for (const op of surface) {
		paintStroke(session, { ...op, target: { layer: 'surface', value: op.value }, now: 0 });
	}
	for (const op of relief) {
		paintStroke(session, { ...op, target: { layer: 'relief', value: op.value }, now: 0 });
	}
	for (const op of cover) {
		paintStroke(session, { ...op, target: { layer: 'cover', value: op.value }, now: 0 });
	}
	const { political, polities } = gridRealms(REALM_COLUMNS, REALM_ROWS);
	for (const [index, { id, classId, color }] of polities.entries()) {
		paintPolity(session, {
			entityId: id,
			classId,
			name: `Realm ${index + 1}`,
			color,
			strokes: political.filter(({ value }) => value === id),
			now: 0,
		});
		flyFlag(session, id);
	}
	for (const [index, piece] of scatteredPieces(PIECES, polities).entries()) {
		standPiece(session, piece, `Host ${index + 1}`, polities);
	}
	for (const [index, { id, kind, classId, x, y, anchor }] of scatteredPoints(
		SETTLEMENTS,
	).entries()) {
		placePoint(session, {
			entityId: id,
			featureId: `f_${index}`,
			kind,
			classId,
			name: `Settlement ${index + 1}`,
			at: { x, y },
			...(anchor ? { anchor } : {}),
		});
	}
	// A route that joins another comes after it in the list: it is drawn once that one is.
	for (const { id, classId, path, corridorM, from, to } of scatteredRoutes(ROUTES)) {
		drawRoute(session, {
			featureId: id,
			classId,
			path,
			corridorM,
			...(from ? { from } : {}),
			...(to ? { to } : {}),
		});
	}
	const file = testInfo.outputPath('heavy.world');
	const { writeFile } = await import('node:fs/promises');
	await writeFile(file, exportWorldFile(doc, 'Heavy continent', 0));

	await page.addInitScript(() => {
		const counted = { draws: 0, corners: 0 };
		(window as unknown as { drawCalls: typeof counted }).drawCalls = counted;
		const gl = WebGL2RenderingContext.prototype;
		const drawElements = gl.drawElements;
		gl.drawElements = function (...args) {
			counted.draws += 1;
			counted.corners += args[1];
			return drawElements.apply(this, args);
		};
	});

	await page.goto('/worlds');
	await page.getByLabel('Import a world file').setInputFiles(file);
	const opened = Date.now();
	await page.getByRole('listitem').filter({ hasText: 'Heavy continent' }).getByRole('link').click();
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0', { timeout: 300_000 });
	const firstOpenMs = Date.now() - opened;
	await fitWorld(page);

	const gpu = await page.evaluate(() => {
		const gl = document.createElement('canvas').getContext('webgl2');
		const info = gl?.getExtension('WEBGL_debug_renderer_info');
		return info && gl ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '?';
	});

	const rows = [];
	let magnification = 1;
	for (const target of MAGNIFICATIONS) {
		const reading = await canvas.evaluate(
			(host, { zoom, sensitivity, frames, warmUp, idleMs, radius, perTurn }) =>
				new Promise<Reading>((resolve) => {
					const counted = (window as unknown as { drawCalls: { draws: number; corners: number } })
						.drawCalls;
					const box = host.getBoundingClientRect();
					const wheel = (init: WheelEventInit) =>
						host.dispatchEvent(
							new WheelEvent('wheel', {
								clientX: box.left + box.width / 2,
								clientY: box.top + box.height / 2,
								bubbles: true,
								cancelable: true,
								...init,
							}),
						);
					if (zoom !== 1) wheel({ deltaY: -Math.log(zoom) / sensitivity, ctrlKey: true });
					const intervals: number[] = [];
					let step = 0;
					let drawings = 0;
					let lastDrawn = 0;
					let drawsSeen = 0;
					let drawsAtStart = 0;
					let cornersAtStart = 0;
					let idleDraws = 0;
					// The renderer draws on the frame after a change. Each frame's move is made once
					// that frame's drawing is done, so the next frame has one to draw: a move asked
					// for from a task, not from within the frame, takes its place after the drawing.
					const afterDrawing = new MessageChannel();
					afterDrawing.port1.onmessage = () => requestAnimationFrame(pan);
					const pan = (now: number) => {
						if (counted.draws !== drawsSeen) {
							drawsSeen = counted.draws;
							drawings += 1;
							if (drawings === warmUp) {
								drawsAtStart = counted.draws;
								cornersAtStart = counted.corners;
							}
							if (drawings > warmUp) intervals.push(now - lastDrawn);
							lastDrawn = now;
						}
						if (intervals.length >= frames) {
							resolve({
								idleDraws,
								intervals,
								draws: counted.draws - drawsAtStart,
								corners: counted.corners - cornersAtStart,
							});
							return;
						}
						const turn = (step / perTurn) * Math.PI * 2;
						wheel({ deltaX: radius * Math.cos(turn), deltaY: radius * Math.sin(turn) });
						step += 1;
						afterDrawing.port2.postMessage(0);
					};
					// Nothing moves first: once the zoom is drawn, a map at rest should draw nothing.
					requestAnimationFrame(() =>
						requestAnimationFrame(() => {
							const before = counted.draws;
							setTimeout(() => {
								idleDraws = counted.draws - before;
								drawsSeen = counted.draws;
								requestAnimationFrame(pan);
							}, idleMs);
						}),
					);
				}),
			{
				zoom: target / magnification,
				sensitivity: WHEEL_ZOOM_SENSITIVITY,
				frames: MEASURED_FRAMES,
				warmUp: WARM_UP_FRAMES,
				idleMs: IDLE_MS,
				radius: PAN_RADIUS_PX,
				perTurn: PAN_FRAMES_PER_TURN,
			},
		);
		magnification = target;
		const sorted = [...reading.intervals].sort((a, b) => a - b);
		const mean = sorted.reduce((sum, ms) => sum + ms, 0) / sorted.length;
		rows.push({
			magnification: `${target * 100}%`,
			frameMs: Math.round(mean * 10) / 10,
			p95FrameMs: Math.round((sorted[Math.floor(sorted.length * PERCENTILE_95)] ?? 0) * 10) / 10,
			drawsPerFrame: Math.round(reading.draws / reading.intervals.length),
			trianglesPerFrame: Math.round(
				reading.corners / CORNERS_PER_TRIANGLE / reading.intervals.length,
			),
			drawsAtRest: reading.idleDraws,
		});
	}
	console.log(JSON.stringify({ gpu, canvas: SCREEN, firstOpenMs, rows }));
	expect(rows).toHaveLength(MAGNIFICATIONS.length);
});
