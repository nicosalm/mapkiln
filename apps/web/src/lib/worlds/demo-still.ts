// What the landing page's still was rendered from (PLAN D136): its world, and where it is looked
// at. A test holds the still to them, so a change to either fails until the still is rendered
// again (`routes/(site)/hero-still.e2e.ts`).
import { readFileSync } from 'node:fs';
import { DEMO_VIEW } from './demo-opening';

const WORLD_FILE = new URL('../assets/landing/demo.world', import.meta.url);
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;

/** A short name for everything the still shows, which changes whenever any of it does. */
export function demoStillOf(): string {
	const shown = Buffer.concat([readFileSync(WORLD_FILE), Buffer.from(JSON.stringify(DEMO_VIEW))]);
	let hash = FNV_OFFSET;
	for (const byte of shown) hash = Math.imul(hash ^ byte, FNV_PRIME);
	return (hash >>> 0).toString(HEX);
}
