// The app's own styles: the mascot's frames come and go by them.
import '../../../routes/layout.css';
import { describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Ember from './ember.svelte';

const SWAY_MS = 560;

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
});
