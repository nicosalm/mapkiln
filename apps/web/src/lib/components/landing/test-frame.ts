import { onTestFinished } from 'vitest';

export const DARK_CLASS = 'dark';

/**
 * A fresh `main` at the end of the page for one test to draw into, as the page's own is, gone
 * when it ends.
 */
export function frame(widthPx?: number): HTMLElement {
	const target = document.body.appendChild(document.createElement('main'));
	if (widthPx) target.style.width = `${widthPx}px`;
	onTestFinished(() => {
		target.remove();
		document.documentElement.classList.remove(DARK_CLASS);
	});
	return target;
}

const DWELLS = ['--duration-dwell', '--duration-linger', '--duration-read'];

/** Dwells short enough for a test to watch a tour go round, back to the tokens' when it ends. */
export function quickDwells(ms: number) {
	const style = document.documentElement.style;
	for (const token of DWELLS) style.setProperty(token, `${ms}ms`);
	onTestFinished(() => {
		for (const token of DWELLS) style.removeProperty(token);
	});
}

/** A step of the tour that runs, records what its panel reports and whether it was stopped. */
export function tourStep(on = true) {
	const reports: number[] = [];
	const state = { on, running: on, stopped: false };
	return {
		reports,
		state,
		step: {
			get on() {
				return state.on && !state.stopped;
			},
			get running() {
				return state.running && !state.stopped;
			},
			report: (fraction: number) => reports.push(fraction),
			stop: () => {
				state.stopped = true;
			},
		},
	};
}
