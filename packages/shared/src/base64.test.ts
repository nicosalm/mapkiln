import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from './base64';

describe('base64', () => {
	it('matches the standard encoding, padding included', () => {
		const text = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
		expect(toBase64(text('Man'))).toBe('TWFu');
		expect(toBase64(text('Ma'))).toBe('TWE=');
		expect(toBase64(text('M'))).toBe('TQ==');
		expect(toBase64(new Uint8Array())).toBe('');
	});

	it('reads back any bytes it wrote', () => {
		fc.assert(
			fc.property(fc.uint8Array(), (bytes) => {
				expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
			}),
		);
	});

	it('refuses what is not base64', () => {
		expect(() => fromBase64('TW u')).toThrow('Not base64');
	});
});
