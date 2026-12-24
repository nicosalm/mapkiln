import { userEvent } from 'vitest/browser';

/**
 * Takes the mouse away, as a tablet has none. The browser's tests share one real pointer: left by an
 * earlier test over what is tapped here, it hovers, and opens again the tooltip a tap has closed.
 */
export async function noMouse(): Promise<void> {
	const corner = document.body.appendChild(document.createElement('div'));
	corner.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 4px; height: 4px';
	await userEvent.hover(corner);
	corner.remove();
}

/** Taps an element as a finger does: the browser sends the pointer's events, then the click. */
export function tap(element: Element): void {
	for (const type of ['pointerdown', 'pointerup', 'pointerout', 'pointerleave']) {
		element.dispatchEvent(
			new PointerEvent(type, {
				pointerType: 'touch',
				pointerId: 7,
				bubbles: type !== 'pointerleave',
			}),
		);
	}
	(element as HTMLElement).click();
}
