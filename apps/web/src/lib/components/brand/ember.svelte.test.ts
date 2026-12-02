// The app's own styles: the mascot's frames come and go by them.
import '../../../routes/layout.css';
import { describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Ember from './ember.svelte';
import { EMBER } from './ember-frames';

/** CSS pixels to a sprite's pixel (`ember.svelte`). */
const PIXEL_PX = 2;
const SWAY_MS = 560;
const BLINK_MS = 3600;
/** A moment within a blink, which comes at the end of its span. */
const BLINKING_MS = BLINK_MS - 50;

async function shown() {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(Ember, { target });
	const svg = target.querySelector('svg');
	if (!svg) throw new Error('no mascot');
	return svg;
}

/** Every animation on the page stopped at one moment of its run. */
function at(ms: number) {
	for (const animation of document.getAnimations()) {
		animation.pause();
		animation.currentTime = ms;
	}
}

const frameShown = (svg: SVGSVGElement) =>
	[...svg.querySelectorAll<SVGGElement>('[data-frame]')]
		.filter(
			(frame) =>
				getComputedStyle(frame).visibility === 'visible' &&
				Number(getComputedStyle(frame).opacity) > 0,
		)
		.filter((frame) => Number(getComputedStyle(frame.parentElement as Element).opacity) > 0)
		.map((frame) => frame.dataset.frame);

describe('the mascot', () => {
	it('is drawn at a whole number of screen pixels to its own, so its edges stay crisp', async () => {
		const svg = await shown();
		expect(svg.getAttribute('width')).toBe(String((EMBER.blink[0]?.length ?? 0) * PIXEL_PX));
		expect(svg.getAttribute('height')).toBe(String(EMBER.blink.length * PIXEL_PX));
		expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
	});

	it('is decoration, hidden from a screen reader', async () => {
		const svg = await shown();
		expect(svg.getAttribute('aria-hidden')).toBe('true');
	});

	it('shows one frame at a time, its flame swaying through four of them', async () => {
		const svg = await shown();
		const seen = [0, 1, 2, 3].map((quarter) => {
			at((quarter + 0.5) * (SWAY_MS / 4));
			return frameShown(svg);
		});
		expect(seen).toEqual([['0'], ['1'], ['2'], ['3']]);
	});

	it('shuts its eyes for a moment at the end of each blink’s span', async () => {
		const svg = await shown();
		at(BLINKING_MS);
		expect(frameShown(svg)).toEqual(['blink']);
	});
});
