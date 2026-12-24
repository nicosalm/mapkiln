// What the code's own errors say goes into error reports (PLAN D153). A report takes out what a
// message quotes, addresses, ids and tokens; a name set bare in a message it could not tell from
// the words round it, so none is ever put there.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../../../..');
const SOURCES = ['apps/web/src', 'apps/realtime/src', 'packages'].map((path) => join(ROOT, path));
const SOURCE = /\.(ts|svelte)$/;
const TEST = /\.(test|e2e)\.ts$/;
const SKIPPED = new Set(['node_modules', 'testing']);
/** An error made with a template, up to the end of the template. */
const MADE = /(?:\w*Error|super)\(\s*`([^`]*)`/g;
const TYPED =
	/\$\{[^}]*(name|title|email|label|description|text|note|bio|website|query|word)\b[^}]*\}/i;
/** The site's own name. */
const OWN = /\$\{SITE\.name\}/g;

function filesIn(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : filesIn(path);
		return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
	});
}

it('puts nothing a person typed into an error’s message', () => {
	const found = SOURCES.flatMap(filesIn).flatMap((path) =>
		[...readFileSync(path, 'utf8').matchAll(MADE)]
			.map(([, message = '']) => message.replace(OWN, ''))
			.filter((message) => TYPED.test(message))
			.map((message) => `${path.slice(ROOT.length)}: ${message}`),
	);
	expect(found).toEqual([]);
});
