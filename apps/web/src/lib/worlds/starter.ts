// The starter continent (PLAN D119): ordinary strokes made from the world's own seed. A new world
// can begin with one, and the editor can paint one into a world with nothing in it.
import { type PaintStroke, readMeta } from '@map/doc';
import { starterContinent } from '@map/engine';
import { resolveContentPack, starterGenerator } from '@map/packs';
import type * as Y from 'yjs';
import { worldBounds } from '../editor/derive-input';

/** Whether these content packs name the classes a starter continent is painted with. */
export function offersStarter(packs: readonly string[]): boolean {
	return resolveContentPack(packs).starter !== undefined;
}

/** The strokes of the world's starter continent, in painting order. Empty if its packs offer none. */
export function starterStrokes(doc: Y.Doc, now: number): PaintStroke[] {
	const meta = readMeta(doc);
	const classes = resolveContentPack(meta.packs).starter;
	if (!classes) return [];
	const { surface, relief, cover } = starterContinent(
		worldBounds(meta),
		meta.seed,
		starterGenerator,
		classes,
	);
	return [
		...surface.map(
			(op) => ({ ...op, target: { layer: 'surface', value: op.value }, now }) as const,
		),
		...relief.map((op) => ({ ...op, target: { layer: 'relief', value: op.value }, now }) as const),
		...cover.map((op) => ({ ...op, target: { layer: 'cover', value: op.value }, now }) as const),
	];
}
