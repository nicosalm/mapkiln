// The Worker's own settings without its browser, which a card asked for in a test would start.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

/** Writes the settings to a file of their own; where it is. */
export function browserlessConfig(): string {
	const { $schema, browser, env, ...settings } = JSON.parse(
		readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8'),
	);
	const path = join(mkdtempSync(join(tmpdir(), 'mapkiln-room-')), 'wrangler.json');
	writeFileSync(path, JSON.stringify({ ...settings, main: join(ROOT, settings.main) }));
	return path;
}
