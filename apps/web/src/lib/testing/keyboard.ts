import { userEvent } from 'vitest/browser';

/**
 * Puts the keyboard just before `target`'s content, so the next Tab reaches the first thing in
 * it that takes the focus. A click is what brings the keyboard into the test's frame at all.
 */
export async function keyboardBefore(target: HTMLElement): Promise<void> {
	const start = target.insertBefore(document.createElement('button'), target.firstChild);
	start.textContent = 'Start';
	await userEvent.click(start);
}
