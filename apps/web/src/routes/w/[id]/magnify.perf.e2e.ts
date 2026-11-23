// Frame rate while magnifying the heavy reference continent (PLAN M0 exit: 60 fps). On demand:
// `PERF=1 pnpm --filter web test:e2e magnify`. Reported, not asserted: it depends on the GPU.
import { createSession, createWorldDoc, exportWorldFile, paintStroke } from '@map/doc';
import { heavyContinent } from '@map/engine/fixtures';
import { expect, test } from '@playwright/test';
import { NEW_WORLD_INIT } from '../../../lib/worlds/worlds';

const STROKES = 1_000;
const MEASURED_FRAMES = 240;
const WHEEL_DELTA_PX = 40;
/** Zoom direction flips every this many frames, sweeping the whole magnification range. */
const FRAMES_PER_SWEEP = 60;
const PERCENTILE_95 = 0.95;
const MS_PER_SECOND = 1_000;

test.skip(!process.env.PERF, 'performance run only');
test.use({
	launchOptions: { args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] },
});

test('magnifies the heavy continent smoothly', async ({ page }, testInfo) => {
	test.setTimeout(300_000);
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'perf');
	for (const op of heavyContinent(STROKES)) {
		paintStroke(session, { ...op, target: { layer: 'surface', value: op.value }, now: 0 });
	}
	const file = testInfo.outputPath('heavy.world');
	const { writeFile } = await import('node:fs/promises');
	await writeFile(file, exportWorldFile(doc, 'Heavy continent', 0));

	await page.goto('/');
	await page.getByLabel('Import a world file').setInputFiles(file);
	await page.getByRole('listitem').filter({ hasText: 'Heavy continent' }).getByRole('link').click();
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas).toHaveAttribute('data-op-count', String(STROKES), { timeout: 120_000 });
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0', { timeout: 120_000 });

	const result = await canvas.evaluate(
		(host, { frames, delta, sweep }) =>
			new Promise<{ intervals: number[]; renderer: string }>((resolve) => {
				const gl = document.createElement('canvas').getContext('webgl2');
				const info = gl?.getExtension('WEBGL_debug_renderer_info');
				const renderer = info && gl ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '?';
				const box = host.getBoundingClientRect();
				const intervals: number[] = [];
				let last = performance.now();
				let frame = 0;
				const step = (now: number) => {
					if (frame > 0) intervals.push(now - last);
					last = now;
					const direction = Math.floor(frame / sweep) % 2 === 0 ? -1 : 1;
					host.dispatchEvent(
						new WheelEvent('wheel', {
							deltaY: direction * delta,
							deltaMode: 0,
							ctrlKey: true,
							clientX: box.left + box.width / 2,
							clientY: box.top + box.height / 2,
							bubbles: true,
							cancelable: true,
						}),
					);
					frame += 1;
					if (frame <= frames) requestAnimationFrame(step);
					else resolve({ intervals, renderer });
				};
				requestAnimationFrame(step);
			}),
		{ frames: MEASURED_FRAMES, delta: WHEEL_DELTA_PX, sweep: FRAMES_PER_SWEEP },
	);
	const sorted = [...result.intervals].sort((a, b) => a - b);
	const mean = sorted.reduce((sum, ms) => sum + ms, 0) / sorted.length;
	const report = {
		gpu: result.renderer,
		meanFps: Math.round(MS_PER_SECOND / mean),
		p95FrameMs: Math.round((sorted[Math.floor(sorted.length * PERCENTILE_95)] ?? 0) * 10) / 10,
		worstFrameMs: Math.round((sorted.at(-1) ?? 0) * 10) / 10,
	};
	console.log(JSON.stringify(report));
	expect(result.intervals.length).toBe(MEASURED_FRAMES);
});
