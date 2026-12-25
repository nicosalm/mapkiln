// What of a map an export shows: all of it, the land with clear water round it, or what the
// canvas shows.
import type { Bounds, Scene } from '@map/scene';
import { labelBox } from '../editor/readable-names';
import { landInView } from '../worlds/preview';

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

const holds = (outer: Bounds, inner: Bounds) =>
	outer.minX <= inner.minX &&
	outer.minY <= inner.minY &&
	outer.maxX >= inner.maxX &&
	outer.maxY >= inner.maxY;

/** The smallest rectangle that holds two. */
const around = (a: Bounds, b: Bounds): Bounds => ({
	minX: Math.min(a.minX, b.minX),
	minY: Math.min(a.minY, b.minY),
	maxX: Math.max(a.maxX, b.maxX),
	maxY: Math.max(a.maxY, b.maxY),
});

/** Clear space kept past a name that a crop is grown for. */
const NAME_MARGIN_MM = 2;

/** A crop grown, inside the map, until its edge runs through no name. */
function wholeNames(crop: Bounds, scene: Scene): Bounds {
	const { labels = [], pieces = [], terrain, extent, metersPerMm } = scene;
	const marginM = NAME_MARGIN_MM * metersPerMm;
	const names = [...labels, ...pieces.flatMap(({ label }) => label ?? [])].flatMap((label) => {
		const { minX, minY, maxX, maxY } = labelBox(label, terrain.liftPerM);
		const box = {
			minX: minX - marginM,
			minY: minY - marginM,
			maxX: maxX + marginM,
			maxY: maxY + marginM,
		};
		return shared(box, extent) ?? [];
	});
	let grown = crop;
	const cut = (name: Bounds) => shared(name, grown) !== undefined && !holds(grown, name);
	for (let name = names.find(cut); name; name = names.find(cut)) grown = around(grown, name);
	return grown;
}

/**
 * The areas a map can be exported at, the largest first. The crop to the land has the land's own
 * shape, so that no space is lost to the sea, and holds every name whole. With decorations shown
 * there is no such crop, which would cut through them. `inView` is what the canvas shows of the page.
 */
export function exportAreas(scene: Scene, inView: Bounds): ExportArea[] {
	const whole = scene.sheet?.bounds ?? scene.extent;
	const land = scene.sheet ? undefined : landInView(scene);
	const view = shared(inView, whole);
	return [
		{ id: 'map', label: 'Full map', bounds: whole },
		...(land ? [{ id: 'land', label: 'Land', bounds: wholeNames(land, scene) } as const] : []),
		...(view ? [{ id: 'view', label: 'Current view', bounds: view } as const] : []),
	];
}

/** The area an export starts from: the land where it can be cropped to, or else the full map. */
export function firstArea(areas: readonly ExportArea[]): ExportArea | undefined {
	return areas.find(({ id }) => id === 'land') ?? areas[0];
}
