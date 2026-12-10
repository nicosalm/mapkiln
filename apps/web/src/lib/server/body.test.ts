import { describe, expect, it } from 'vitest';
import { declaresAtMost } from './body';

const declaring = (length?: string) => ({
	headers: new Headers(length === undefined ? {} : { 'content-length': length }),
});

describe('a body held to a size by the length it declares', () => {
	it('passes one of at most that size', () => {
		expect(declaresAtMost(declaring('0'), 100)).toBe(true);
		expect(declaresAtMost(declaring('100'), 100)).toBe(true);
	});

	it('turns away one that is longer, declares no length, or declares what is no length', () => {
		expect(declaresAtMost(declaring('101'), 100)).toBe(false);
		expect(declaresAtMost(declaring(), 100)).toBe(false);
		expect(declaresAtMost(declaring('many'), 100)).toBe(false);
	});
});
