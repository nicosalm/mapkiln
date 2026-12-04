import { afterEach, describe, expect, it } from 'vitest';
import { isControl, isTyping, keepsKey, passesTooltip } from './key-guards';

/** Markup put on the page for a test, and the element in it a key is pressed on. */
function pressedOn(markup: string, selector: string): Element {
	const host = document.createElement('div');
	host.dataset.test = 'key-guards';
	host.innerHTML = markup;
	document.body.appendChild(host);
	const target = host.querySelector(selector);
	if (!target) throw new Error(`nothing matches ${selector}`);
	return target;
}

afterEach(() => {
	for (const host of document.querySelectorAll('[data-test="key-guards"]')) host.remove();
});

describe('where a key is no shortcut of the editor’s', () => {
	it('is typed into a field', () => {
		expect(isTyping(pressedOn('<input />', 'input'))).toBe(true);
		expect(isTyping(pressedOn('<textarea></textarea>', 'textarea'))).toBe(true);
		expect(isTyping(pressedOn('<select></select>', 'select'))).toBe(true);
		expect(isTyping(pressedOn('<div contenteditable="true"></div>', 'div'))).toBe(true);
		expect(isTyping(pressedOn('<button></button>', 'button'))).toBe(false);
		expect(isTyping(null)).toBe(false);
	});

	it('is pressed in a menu or a dialog that is open, which keeps its keys', () => {
		const inside = '<button id="in"></button>';
		expect(keepsKey(pressedOn(`<div role="menu">${inside}</div>`, '#in'))).toBe(true);
		expect(keepsKey(pressedOn(`<div role="dialog"><p>${inside}</p></div>`, '#in'))).toBe(true);
		expect(keepsKey(pressedOn(`<div role="alertdialog">${inside}</div>`, '#in'))).toBe(true);
		expect(keepsKey(pressedOn('<div role="menu"></div>', '[role="menu"]'))).toBe(true);
		expect(keepsKey(pressedOn('<input />', 'input'))).toBe(true);
		// A panel beside the map is no dialog: the editor's keys work with the keyboard in it.
		expect(keepsKey(pressedOn(`<section aria-label="Outline">${inside}</section>`, '#in'))).toBe(
			false,
		);
		expect(keepsKey(document.body)).toBe(false);
	});

	it('is Escape taken by the tooltip of the control the keyboard is on, not by one the pointer brought up', () => {
		const tipped = pressedOn(
			'<button data-tooltip-trigger data-state="delayed-open"></button>',
			'button',
		);
		const map = pressedOn('<div role="application" tabindex="0"></div>', '[role="application"]');
		expect(passesTooltip('Escape', map)).toBe(true);
		expect(passesTooltip('Escape', document.body)).toBe(true);
		expect(passesTooltip('Escape', tipped)).toBe(false);
		expect(passesTooltip('v', map)).toBe(false);
		tipped.setAttribute('data-state', 'closed');
		expect(passesTooltip('Escape', map)).toBe(false);
	});

	it('is Space on a control, which it presses: on anything but the map and the page itself', () => {
		expect(isControl(pressedOn('<button></button>', 'button'))).toBe(true);
		const map = '<div role="application" tabindex="0"><button id="bar"></button></div>';
		expect(isControl(pressedOn(map, '[role="application"]'))).toBe(false);
		// What stands on the map is a control of its own.
		expect(isControl(pressedOn(map, '#bar'))).toBe(true);
		expect(isControl(document.body)).toBe(false);
		expect(isControl(null)).toBe(false);
	});
});
