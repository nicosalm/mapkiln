// An answer this browser keeps between visits, so a page draws it at once and then the new one
// (PLAN D117, D124). It is read back only while it has the shape the app reads, and is none where
// the browser keeps nothing: the page then waits for its answer, as it did before.
import type { z } from 'zod';

export interface Kept<T> {
	read(): T | undefined;
	keep(value: T): void;
	forget(): void;
}

export function kept<T>(key: string, schema: z.ZodType<T>): Kept<T> {
	return {
		read() {
			try {
				const read = schema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
				return read.success ? read.data : undefined;
			} catch {
				return undefined;
			}
		},
		keep(value) {
			try {
				localStorage.setItem(key, JSON.stringify(value));
			} catch {
				// As above: without storage nothing is kept.
			}
		},
		forget() {
			try {
				localStorage.removeItem(key);
			} catch {
				// As above.
			}
		},
	};
}
