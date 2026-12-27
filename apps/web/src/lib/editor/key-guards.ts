// Where a key pressed on the editor's page is no shortcut of the editor's: it belongs to what
// it is pressed in.

/** A menu or a dialog that is open keeps the keys pressed in it. */
const KEEPS_KEYS = '[role="menu"], [role="dialog"], [role="alertdialog"]';
/** The map takes the keyboard as one thing: Space held on it moves it. */
const MAP = '[role="application"]';
/** A control whose tooltip is open, as bits-ui marks it. */
const OPEN_TOOLTIP_TRIGGER =
	'[data-tooltip-trigger]:is([data-state="delayed-open"], [data-state="instant-open"])';

/** Whether a key is typed into a field. */
export function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
	);
}

/** Whether a key is pressed in a menu or a dialog that is open. */
export function inMenuOrDialog(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(KEEPS_KEYS) !== null;
}

/** Whether a key belongs to where it is pressed: typed into a field, or pressed in a menu or a dialog. */
export function keepsKey(target: EventTarget | null): boolean {
	return isTyping(target) || inMenuOrDialog(target);
}

/**
 * Whether Escape, taken by an open tooltip, goes on to the editor as well: the tooltip was
 * brought up by the pointer, not by the keyboard on its control. A tooltip says what a control
 * does and keeps nothing from the map; one on the control the keyboard is on closes alone, so
 * it can be dismissed without losing anything (WCAG 2.2, 1.4.13).
 */
export function passesTooltip(key: string, target: EventTarget | null): boolean {
	if (key !== 'Escape') return false;
	const trigger = document.querySelector(OPEN_TOOLTIP_TRIGGER);
	return trigger !== null && !(target instanceof Node && trigger.contains(target));
}

/** Whether the keyboard is on a control, which Space presses: on anything but the map and the page itself. */
export function isControl(target: EventTarget | null): boolean {
	return target instanceof Element && target !== target.ownerDocument.body && !target.matches(MAP);
}
