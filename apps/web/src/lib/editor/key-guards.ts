// Where a key pressed on the editor's page is no shortcut of the editor's: it belongs to what
// it is pressed in.

/** A menu or a dialog that is open keeps the keys pressed in it. */
const KEEPS_KEYS = '[role="menu"], [role="dialog"], [role="alertdialog"]';
/** The map takes the keyboard as one thing: Space held on it moves it. */
const MAP = '[role="application"]';

/** Whether a key is typed into a field. */
export function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
	);
}

/** Whether a key belongs to where it is pressed: typed into a field, or pressed in a menu or a dialog. */
export function keepsKey(target: EventTarget | null): boolean {
	return isTyping(target) || (target instanceof Element && target.closest(KEEPS_KEYS) !== null);
}

/** Whether the keyboard is on a control, which Space presses: on anything but the map and the page itself. */
export function isControl(target: EventTarget | null): boolean {
	return target instanceof Element && target !== target.ownerDocument.body && !target.matches(MAP);
}
