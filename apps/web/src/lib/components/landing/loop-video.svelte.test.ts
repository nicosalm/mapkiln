// The app's own styles: axe judges the pause button as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LoopVideo from './loop-video.svelte';
import { DARK_CLASS, frame } from './test-frame';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const props = { src: '', poster: PIXEL, width: 320, height: 200, label: 'The editor at work.' };

/** Playing with no file behind it would fail; the test needs only that play and pause are asked for. */
function media() {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
	const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	return { play, pause };
}

describe('loop video', () => {
	it('loops muted, labelled, and pauses and plays again from its button', async () => {
		const { play, pause } = media();
		await render(LoopVideo, { target: frame(), props });
		const video = page.getByLabelText('The editor at work.').element() as HTMLVideoElement;
		expect(video.muted).toBe(true);
		expect(video.loop).toBe(true);
		await expect.poll(() => play.mock.calls.length).toBe(1);
		await page.getByRole('button', { name: 'Pause the recording' }).click();
		expect(pause).toHaveBeenCalled();
		await page.getByRole('button', { name: 'Play the recording' }).click();
		await expect.poll(() => play.mock.calls.length).toBe(2);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		media();
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(LoopVideo, { target: frame(), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
