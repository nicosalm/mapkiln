// A digest of what a tile holds, to the last bit. A tile is worked out again whenever what it
// reads has changed, and often comes out as it was: told by what it holds, it is then the same
// tile to everything built on it, and none of that is worked out again.
import { WORD_DIGEST } from './grid';

type Field = Float32Array | Int32Array | Int16Array | Uint8Array;

const WORD_BYTES = 4;
/** What stands in for a field a tile does not have, where one it has adds its length. */
const ABSENT = -1;
const HEX = 16;

const double = new Float64Array(1);
const doubleHalves = new Int32Array(double.buffer);

/**
 * Two word streams over whole numbers, strings and fields (see `WORD_DIGEST`): a field is read
 * a 32-bit word at a time, since a tile's fields are read whole each time it is worked out.
 * Only a cache key on this machine: the words are in the machine's own byte order.
 */
export class ContentDigest {
	private a: number = WORD_DIGEST.seedA;
	private b: number = WORD_DIGEST.seedB;

	/** A whole number: a count, a place, a flag. */
	add(value: number): this {
		const { primeA, primeB, shift } = WORD_DIGEST;
		const word = value | 0;
		this.a = Math.imul(this.a ^ word, primeA);
		let b = Math.imul(this.b + word, primeB);
		b ^= b >>> shift;
		this.b = b;
		return this;
	}

	/** Every bit of a number, where `add` keeps only its low 32 as an integer. */
	addNumber(value: number): this {
		double[0] = value;
		return this.add(doubleHalves[0] ?? 0).add(doubleHalves[1] ?? 0);
	}

	addString(text: string): this {
		this.add(text.length);
		for (let i = 0; i < text.length; i++) this.add(text.charCodeAt(i));
		return this;
	}

	/** Every bit of a field. One a tile does not have reads apart from an empty one. */
	addField(field: Field | undefined): this {
		if (!field) return this.add(ABSENT);
		this.add(field.length);
		// Read into locals before the loops: the test runner reads an imported binding through a
		// getter, every time.
		const { primeA, primeB, shift } = WORD_DIGEST;
		let { a, b } = this;
		const held = new Uint8Array(field.buffer, field.byteOffset, field.byteLength);
		// Words start at whole words of their buffer: a field that starts elsewhere is read from a copy.
		const bytes = field.byteOffset % WORD_BYTES === 0 ? held : held.slice();
		const whole = bytes.length - (bytes.length % WORD_BYTES);
		const words = new Int32Array(bytes.buffer, bytes.byteOffset, whole / WORD_BYTES);
		for (let w = 0; w < words.length; w++) {
			const word = words[w] ?? 0;
			a = Math.imul(a ^ word, primeA);
			b = Math.imul(b + word, primeB);
			b ^= b >>> shift;
		}
		for (let k = whole; k < bytes.length; k++) {
			const word = bytes[k] ?? 0;
			a = Math.imul(a ^ word, primeA);
			b = Math.imul(b + word, primeB);
			b ^= b >>> shift;
		}
		this.a = a;
		this.b = b;
		return this;
	}

	digest(): string {
		return `${(this.a >>> 0).toString(HEX)}:${(this.b >>> 0).toString(HEX)}`;
	}
}
