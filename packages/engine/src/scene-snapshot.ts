// The derived scene as storable data. Deriving a big world from nothing takes seconds, so the
// app keeps the last scene in IndexedDB and shows it at once on reopening, while the engine
// derives the same thing again behind it to have its caches ready for the first edit.
import { Fingerprint } from '@map/shared';
import type { Derived, DeriveInput } from './derive';

export interface SceneSnapshot {
	/**
	 * Names the code that derived the scene, however the app tells its builds apart. A scene
	 * from any other build is never shown: nothing else says the two would derive alike.
	 */
	build: string;
	/** What the scene was derived from: see `inputDigest`. */
	digest: string;
	derived: Derived;
}

/**
 * A digest of everything a derive reads. Strokes never change, so each stands for itself by
 * its id, a zone's strokes as much as a layer's; a route goes in by every point of its
 * stroke and of its bends, and by the name it bears; the faces are the build's own, which the snapshot names,
 * so they go in by which of them are at hand: with none, as when their files could not be
 * read, no name is set. Everything else goes in whole, the polities and the names among it.
 */
export function inputDigest({
	layers,
	zones = [],
	routes = [],
	faces,
	...rest
}: DeriveInput): string {
	const digest = new Fingerprint().addString(JSON.stringify(rest));
	digest.addString(JSON.stringify([...(faces?.keys() ?? [])].sort()));
	for (const ops of [layers.surface, layers.relief, layers.cover, layers.political]) {
		digest.add(ops.length);
		for (const op of ops) digest.addString(op.id);
	}
	digest.add(zones.length);
	for (const { id, classId, ops, stand } of zones) {
		digest
			.addString(id)
			.addString(classId)
			.addString(JSON.stringify(stand ?? null));
		digest.add(ops.length);
		for (const op of ops) digest.addString(op.id);
	}
	digest.add(routes.length);
	for (const { id, classId, path, corridorM, from, to, entityId, vias } of routes) {
		digest.addString(id).addString(classId).addNumber(corridorM);
		digest.addString(JSON.stringify([from ?? null, to ?? null, entityId ?? null]));
		digest.add(path.length);
		for (const value of path) digest.addNumber(value);
		digest.add(vias?.length ?? 0);
		for (const value of vias ?? []) digest.addNumber(value);
	}
	return digest.digest();
}

export function snapshotScene(input: DeriveInput, derived: Derived, build: string): SceneSnapshot {
	return { build, digest: inputDigest(input), derived };
}

/**
 * The stored scene, if this build derived it from this very input. Anything else (another
 * build, other strokes or settings, a damaged record) gives nothing, and the scene is simply
 * derived.
 */
export function restoreScene(
	snapshot: unknown,
	input: DeriveInput,
	build: string,
): Derived | undefined {
	if (typeof snapshot !== 'object' || snapshot === null) return undefined;
	const stored = snapshot as Partial<SceneSnapshot>;
	if (stored.build !== build || stored.digest !== inputDigest(input)) return undefined;
	if (!Array.isArray(stored.derived?.scene?.items)) return undefined;
	if (!Array.isArray(stored.derived.places) || !Array.isArray(stored.derived.routes)) {
		return undefined;
	}
	// Nothing was folded to show it.
	return {
		scene: stored.derived.scene,
		places: stored.derived.places,
		routes: stored.derived.routes,
		stats: { opsReplayed: 0 },
	};
}
