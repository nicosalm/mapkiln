import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { base64, encodePng } from './png';

describe('encodePng', () => {
	it('writes a valid signature, header and the pixels', () => {
		const pixels = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
		const png = encodePng(2, 1, pixels);
		expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		const view = new DataView(png.buffer);
		expect(String.fromCharCode(...png.subarray(12, 16))).toBe('IHDR');
		expect(view.getUint32(16)).toBe(2);
		expect(view.getUint32(20)).toBe(1);
		const idatLength = view.getUint32(33);
		const raw = unzlibSync(png.subarray(41, 41 + idatLength));
		expect([...raw]).toEqual([0, ...pixels]);
	});
});

describe('base64', () => {
	it('matches the standard encoding, padding included', () => {
		const text = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
		expect(base64(text('Man'))).toBe('TWFu');
		expect(base64(text('Ma'))).toBe('TWE=');
		expect(base64(text('M'))).toBe('TQ==');
		expect(base64(new Uint8Array())).toBe('');
	});
});
