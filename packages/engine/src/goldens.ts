// Scene goldens: fixture worlds → scene fingerprints. Shared by the Node test (which can
// update the files) and the browser test (which proves every browser derives the same map).
import { inkStyle } from '@map/packs';
import type { Scene } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { deriveInkMap } from './derive';
import { archipelago, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { FoldCache } from './surface';

export interface SceneGolden {
	fingerprint: string;
	/** Vertex count per scene item, so a mismatch shows which item changed. */
	items: Record<string, number>;
}

export function sceneGolden(scene: Scene): SceneGolden {
	const fingerprint = new Fingerprint();
	const items: Record<string, number> = {};
	for (const item of scene.items) {
		fingerprint.addString(item.id).addString(item.layer);
		let vertices = 0;
		for (const ring of item.rings) {
			for (const value of ring) fingerprint.add(Math.round(value));
			vertices += ring.length / 2;
		}
		items[item.id] = vertices;
	}
	return { fingerprint: fingerprint.digest(), items };
}

export function archipelagoGolden(): SceneGolden {
	const { scene } = deriveInkMap({
		ops: archipelago(),
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
	});
	return sceneGolden(scene);
}

/** The raw fold, including provenance. Stored fold snapshots are only valid while this holds. */
export function archipelagoFoldGolden(): string {
	const { land, water } = new FoldCache().fold(archipelago(), FIXTURE_FRAME);
	const fingerprint = new Fingerprint();
	for (const paths of [land, water]) {
		fingerprint.add(paths.length);
		for (const path of paths)
			for (const point of path)
				fingerprint
					.add(point.x)
					.add(point.y)
					.add(point.z ?? 0);
	}
	return fingerprint.digest();
}
