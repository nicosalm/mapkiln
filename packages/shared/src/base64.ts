// Standard base64 with padding, without relying on browser or Node globals.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const SEXTET = 0x3f;
const BYTE = 0xff;

const SEXTETS = new Map([...ALPHABET].map((letter, value) => [letter, value]));

export function toBase64(bytes: Uint8Array): string {
	let out = '';
	for (let i = 0; i < bytes.length; i += 3) {
		const a = bytes[i] ?? 0;
		const b = bytes[i + 1] ?? 0;
		const c = bytes[i + 2] ?? 0;
		const triple = (a << 16) | (b << 8) | c;
		out += ALPHABET[(triple >> 18) & SEXTET];
		out += ALPHABET[(triple >> 12) & SEXTET];
		out += i + 1 < bytes.length ? ALPHABET[(triple >> 6) & SEXTET] : '=';
		out += i + 2 < bytes.length ? ALPHABET[triple & SEXTET] : '=';
	}
	return out;
}

/** Reads what `toBase64` writes. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	const letters = text.replace(/=+$/, '');
	const bytes = new Uint8Array(Math.floor((letters.length * 3) / 4));
	let held = 0;
	let bits = 0;
	let at = 0;
	for (const letter of letters) {
		const value = SEXTETS.get(letter);
		if (value === undefined) throw new Error(`Not base64: "${letter}"`);
		held = (held << 6) | value;
		bits += 6;
		if (bits < 8) continue;
		bits -= 8;
		bytes[at] = (held >> bits) & BYTE;
		held &= (1 << bits) - 1;
		at += 1;
	}
	return bytes;
}
