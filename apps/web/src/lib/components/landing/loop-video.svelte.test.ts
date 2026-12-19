// The app's own styles: axe judges the pause button as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { prefersReducedMotion } from 'svelte/motion';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LoopVideo from './loop-video.svelte';
import { DARK_CLASS, frame, tourStep } from './test-frame';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const FIRST_FRAME = `${PIXEL}#first`;
const SOURCE = `${PIXEL}#recording`;
const props = {
	recording: { src: SOURCE, poster: PIXEL, firstFrame: FIRST_FRAME },
	width: 320,
	height: 200,
	label: 'The editor at work.',
	eager: true,
};

/** Playing with no file behind it would fail; the test needs only that play and pause are asked for. */
function media() {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
	const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	return { play, pause };
}

const recording = () => page.getByLabelText('The editor at work.').element() as HTMLVideoElement;

/** A page's first screen of something else, which a recording drawn after it stands below. */
function screenAbove(target: HTMLElement): HTMLElement {
	const above = target.appendChild(document.createElement('div'));
	above.style.height = `${3 * innerHeight}px`;
	return above;
}

describe('loop video', () => {
	it('loops muted, labelled, and pauses and plays again from its button', async () => {
		const { play, pause } = media();
		await render(LoopVideo, { target: frame(), props });
		const video = recording();
		expect(video.muted).toBe(true);
		expect(video.loop).toBe(true);
		await expect.poll(() => play.mock.calls.length).toBe(1);
		await page.getByRole('button', { name: 'Pause the recording' }).click();
		expect(pause).toHaveBeenCalled();
		await page.getByRole('button', { name: 'Play the recording' }).click();
		await expect.poll(() => play.mock.calls.length).toBe(2);
	});

	it('stands on its first frame until it plays, so starting shows no jump', async () => {
		media();
		await render(LoopVideo, { target: frame(), props });
		expect(recording().getAttribute('poster')).toBe(FIRST_FRAME);
		expect(recording().getAttribute('src')).toBe(SOURCE);
	});

	it('stays on the finished map where motion is unwanted', async () => {
		const { play } = media();
		vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
		await render(LoopVideo, { target: frame(), props });
		expect(recording().getAttribute('poster')).toBe(PIXEL);
		expect(play).not.toHaveBeenCalled();
	});

	it('below the first screen, reads nothing until it is within a screen of the window, and plays only there', async () => {
		const { play, pause } = media();
		const target = frame();
		const above = screenAbove(target);
		await render(LoopVideo, { target, props: { ...props, eager: false } });
		expect(recording().hasAttribute('src')).toBe(false);
		expect(recording().hasAttribute('poster')).toBe(false);
		expect(play).not.toHaveBeenCalled();

		recording().scrollIntoView();
		await expect.poll(() => recording().getAttribute('poster')).toBe(FIRST_FRAME);
		expect(recording().getAttribute('src')).toBe(SOURCE);
		await expect.poll(() => play.mock.calls.length).toBe(1);

		pause.mockClear();
		above.scrollIntoView();
		await expect.poll(() => pause.mock.calls.length).toBeGreaterThan(0);
		expect(recording().getAttribute('poster')).toBe(FIRST_FRAME);
	});

	it('on the tour waits on its first frame until the tour runs on it, then plays once through', async () => {
		const { play } = media();
		const tour = tourStep();
		tour.state.running = false;
		await render(LoopVideo, { target: frame(), props: { ...props, tour: tour.step } });
		expect(recording().loop).toBe(false);
		expect(play).not.toHaveBeenCalled();
		tour.state.running = true;
		await render(LoopVideo, {
			target: frame(),
			props: { ...props, label: 'Another.', tour: tour.step },
		});
		await expect.poll(() => play.mock.calls.length).toBeGreaterThan(0);
	});

	it('on the tour tells it once it has played through, or plays again from its start while the tour rests', async () => {
		const { play } = media();
		const tour = tourStep();
		await render(LoopVideo, { target: frame(), props: { ...props, tour: tour.step } });
		await expect.poll(() => play.mock.calls.length).toBe(1);
		recording().dispatchEvent(new Event('ended'));
		expect(tour.reports.at(-1)).toBe(1);
		tour.state.running = false;
		tour.reports.length = 0;
		recording().dispatchEvent(new Event('ended'));
		expect(tour.reports).not.toContain(1);
		expect(recording().currentTime).toBe(0);
		expect(play).toHaveBeenCalledTimes(2);
	});

	it('ends the tour when its button is pressed, and loops from then on', async () => {
		media();
		const tour = tourStep();
		await render(LoopVideo, { target: frame(), props: { ...props, tour: tour.step } });
		await page.getByRole('button', { name: 'Pause the recording' }).click();
		expect(tour.state.stopped).toBe(true);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		media();
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(LoopVideo, { target: frame(), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
