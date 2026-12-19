// An ellipsis in the interface is three periods, never the one character "…", which a face sets
// narrower and closer than the periods around it. Read from the app's sources, so a new one is
// caught wherever it is written; comments, which no one sees, are left out.
import { expect, it } from 'vitest';

const READ: Record<string, string> = import.meta.glob(
	['../**/*.{svelte,ts}', '!**/*.test.ts', '!**/*.e2e.ts'],
	{ query: '?raw', import: 'default', eager: true },
);
const COMMENT = /^\s*(\/\/|\/?\*|<!--)/;

it('writes every ellipsis as three periods', () => {
	const found = Object.entries(READ).flatMap(([file, text]) =>
		text
			.split('\n')
			.flatMap((line, index) =>
				line.includes('…') && !COMMENT.test(line) ? [`${file}:${index + 1}`] : [],
			),
	);
	expect(Object.keys(READ).length).toBeGreaterThan(100);
	expect(found).toEqual([]);
});
