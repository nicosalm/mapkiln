import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORLD_MAX_BYTES } from '@map/sync';
import { expect, it } from 'vitest';

it('holds every deployment’s worlds to the size the app says they hold', () => {
	const path = resolve(dirname(fileURLToPath(import.meta.url)), '../wrangler.jsonc');
	const config = readFileSync(path, 'utf8');
	const limits = [...config.matchAll(/"DOC_LIMIT_BYTES":\s*(\d+)/g)].map((match) =>
		Number(match[1]),
	);
	expect(limits.length).toBeGreaterThan(0);
	expect(new Set(limits)).toEqual(new Set([WORLD_MAX_BYTES]));
});
