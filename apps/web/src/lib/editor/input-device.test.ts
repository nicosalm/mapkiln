import { afterEach, describe, expect, it, vi } from 'vitest';
import { readInputDevice, saveInputDevice } from './input-device';

const storage = (stored: Record<string, string>) => ({
	getItem: (key: string) => stored[key] ?? null,
	setItem: (key: string, value: string) => {
		stored[key] = value;
	},
});

describe('the input device', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('is told by itself until one is chosen, which this browser remembers', () => {
		vi.stubGlobal('localStorage', storage({}));
		expect(readInputDevice()).toBe('automatic');
		saveInputDevice('mouse');
		expect(readInputDevice()).toBe('mouse');
	});

	it('is told by itself where the browser keeps something else, or nothing', () => {
		vi.stubGlobal('localStorage', storage({ 'mapkiln:input-device': 'joystick' }));
		expect(readInputDevice()).toBe('automatic');
		vi.stubGlobal('localStorage', undefined);
		saveInputDevice('trackpad');
		expect(readInputDevice()).toBe('automatic');
	});
});
