// What the landing page's still was rendered from (PLAN D94): its world's strokes and edits, the
// style it is drawn in and where it is looked at. A test holds the still to them, so a change to
// any of them fails until the still is rendered again (`routes/(site)/hero-still.e2e.ts`).
import { starterContinent } from '@map/engine';
import { DEFAULT_STYLE, resolveContentPack, starterGenerator } from '@map/packs';
import { WORLD } from '../editor/config';
import { DEMO_PEAKS, DEMO_STROKES } from './demo-edits';
import { DEMO_SEED, DEMO_VIEW } from './demo-opening';
import { NEW_WORLD_PACKS } from './worlds';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;

/** A short name for everything the still shows, which changes whenever any of it does. */
export function demoStillOf(): string {
	const classes = resolveContentPack(NEW_WORLD_PACKS).starter;
	const strokes = classes
		? starterContinent(WORLD, DEMO_SEED, starterGenerator, classes)
		: undefined;
	const text = JSON.stringify({
		strokes,
		edits: DEMO_STROKES,
		peaks: DEMO_PEAKS,
		style: DEFAULT_STYLE.id,
		view: DEMO_VIEW,
	});
	let hash = FNV_OFFSET;
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME);
	return (hash >>> 0).toString(HEX);
}
