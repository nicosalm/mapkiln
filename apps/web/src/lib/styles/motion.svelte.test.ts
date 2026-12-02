import { describe, expect, it, onTestFinished } from 'vitest';
import { durationMs } from './motion';

function rootWith(declarations: string): Element {
	const element = document.body.appendChild(document.createElement('div'));
	element.setAttribute('style', declarations);
	onTestFinished(() => {
		element.remove();
	});
	return element;
}

describe('motion tokens', () => {
	it('reads a duration in milliseconds, whether written in ms or s', () => {
		expect(durationMs('--duration-base', rootWith('--duration-base: 200ms'))).toBe(200);
		expect(durationMs('--duration-base', rootWith('--duration-base: 0.24s'))).toBe(240);
	});

	it('reads nothing as no time at all, as for reduced motion', () => {
		expect(durationMs('--duration-base', rootWith('--duration-base: 0ms'))).toBe(0);
		expect(durationMs('--duration-missing', rootWith(''))).toBe(0);
	});
});
