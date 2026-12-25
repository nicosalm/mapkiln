// The build's name (`build-id.ts`): a scene kept in the browser is shown again only if the very
// code that derived it is running.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DERIVING, sourceDigest } from '../../../build-id';

const OURS = /^@map\/(.+)$/;

/** The packages of ours a package is made of, itself among them. */
function madeOf(name: string, found = new Set<string>()): Set<string> {
	if (found.has(name)) return found;
	found.add(name);
	const manifest = new URL(`../../../../../packages/${name}/package.json`, import.meta.url);
	const { dependencies = {} } = JSON.parse(readFileSync(manifest, 'utf8'));
	for (const dependency of Object.keys(dependencies)) {
		const ours = OURS.exec(dependency)?.[1];
		if (ours) madeOf(ours, found);
	}
	return found;
}

describe('the name a build gives the scenes it derives', () => {
	// Regression: the package that sets and measures a map's names was left out, so a change of a
	// face alone went on showing maps set in the old one.
	it('changes with every package of ours the engine is made of', () => {
		expect([...DERIVING].sort()).toEqual([...madeOf('engine')].sort());
	});

	it('is the same for the same code', () => {
		expect(sourceDigest()).toBe(sourceDigest());
	});
});
