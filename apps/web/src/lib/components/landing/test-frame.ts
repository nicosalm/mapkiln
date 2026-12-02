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
