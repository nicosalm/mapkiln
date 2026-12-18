/** A browser's storage held in memory, for tests that run where there is none. */
export function memoryStorage(): Storage {
	const kept = new Map<string, string>();
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
		key: (at: number) => [...kept.keys()][at] ?? null,
		clear: () => kept.clear(),
		get length() {
			return kept.size;
		},
	};
}
