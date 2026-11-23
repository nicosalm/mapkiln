import { type ColorRole, type Ring, type Scene, type SceneItem, sortByLayer } from '@map/scene';

export type ResolvedPalette = Record<ColorRole, string>;

const COORDINATE_DECIMALS = 1;
const MM_PER_INCH = 25.4;

function ringPath(ring: Ring, closed: boolean): string {
	if (ring.length < 4) return '';
	let d = `M${(ring[0] ?? 0).toFixed(COORDINATE_DECIMALS)} ${(ring[1] ?? 0).toFixed(COORDINATE_DECIMALS)}`;
	for (let i = 2; i < ring.length; i += 2) {
		d += `L${(ring[i] ?? 0).toFixed(COORDINATE_DECIMALS)} ${(ring[i + 1] ?? 0).toFixed(COORDINATE_DECIMALS)}`;
	}
	return closed ? `${d}Z` : d;
}

function itemToSvg(item: SceneItem, scene: Scene, palette: ResolvedPalette): string {
	const d = item.rings.map((ring) => ringPath(ring, item.closed)).join('');
	if (!d) return '';
	const fill = item.fill ? palette[item.fill] : 'none';
	const stroke = item.stroke
		? ` stroke="${palette[item.stroke.color]}" stroke-width="${item.stroke.widthMm * scene.metersPerMm}" stroke-linejoin="round" stroke-linecap="round"`
		: '';
	return `<path data-id="${item.id}" d="${d}" fill="${fill}" fill-rule="nonzero"${stroke}/>`;
}

/** Serializes a scene as SVG at its design scale (1 user unit = 1 world meter). */
export function sceneToSvg(scene: Scene, palette: ResolvedPalette): string {
	const { minX, minY, maxX, maxY } = scene.extent;
	const widthMm = (maxX - minX) / scene.metersPerMm;
	const heightMm = (maxY - minY) / scene.metersPerMm;
	const body = sortByLayer(scene.items)
		.map((item) => itemToSvg(item, scene, palette))
		.join('');
	const background = `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${palette.water}"/>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}">${background}${body}</svg>`;
}

export function pixelsForMm(mm: number, dpi: number): number {
	return (mm / MM_PER_INCH) * dpi;
}
