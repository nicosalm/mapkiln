// What of a map an export shows: all of it, the land with clear water round it, or what the
// canvas shows.
import type { Bounds, Scene } from '@map/scene';
import { landFrame } from '../worlds/preview';

export type AreaId = 'map' | 'land' | 'view';

export interface ExportArea {
	id: AreaId;
	label: string;
	bounds: Bounds;
}

/** The part of one rectangle that lies in another; nothing where they do not meet. */
function shared(a: Bounds, b: Bounds): Bounds | undefined {
	const both = {
		minX: Math.max(a.minX, b.minX),
		minY: Math.max(a.minY, b.minY),
		maxX: Math.min(a.maxX, b.maxX),
		maxY: Math.min(a.maxY, b.maxY),
	};
	return both.minX < both.maxX && both.minY < both.maxY ? both : undefined;
}

/**
 * The areas a map can be exported at, the largest first. With decorations shown there is no crop
 * to the land, which would cut through them. `inView` is what the canvas shows of the page.
 */
export function exportAreas(scene: Scene, inView: Bounds): ExportArea[] {
	const whole = scene.sheet?.bounds ?? scene.extent;
	const land = scene.sheet ? undefined : landFrame(scene);
	const view = shared(inView, whole);
	return [
		{ id: 'map', label: 'Full map', bounds: whole },
		...(land ? [{ id: 'land', label: 'Land', bounds: land } as const] : []),
		...(view ? [{ id: 'view', label: 'Current view', bounds: view } as const] : []),
	];
}

/** The area an export starts from: the land where it can be cropped to, or else the full map. */
export function firstArea(areas: readonly ExportArea[]): ExportArea | undefined {
	return areas.find(({ id }) => id === 'land') ?? areas[0];
}
