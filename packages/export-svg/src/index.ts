import {
	type ColorRole,
	type MarksItem,
	type PathItem,
	type RasterItem,
	type Ring,
	type Scene,
	type SceneItem,
	type StrokeStyle,
	sortByLayer,
} from '@map/scene';
import { base64, encodePng } from './png';

export type ResolvedPalette = Record<ColorRole, string>;

const COORDINATE_DECIMALS = 1;
const CHANNELS = 4;
const BYTE_MAX = 255;
const HEX_RADIX = 16;
const MM_PER_INCH = 25.4;

function n(value: number): string {
	return value.toFixed(COORDINATE_DECIMALS);
}

function ringPath(ring: Ring, closed: boolean): string {
	if (ring.length < 4) return '';
	let d = `M${n(ring[0] ?? 0)} ${n(ring[1] ?? 0)}`;
	for (let i = 2; i < ring.length; i += 2) d += `L${n(ring[i] ?? 0)} ${n(ring[i + 1] ?? 0)}`;
	return closed ? `${d}Z` : d;
}

function strokeAttributes(stroke: StrokeStyle, scene: Scene, palette: ResolvedPalette): string {
	return ` stroke="${palette[stroke.color]}" stroke-width="${stroke.widthMm * scene.metersPerMm}" stroke-linejoin="round" stroke-linecap="round"`;
}

function pathToSvg(item: PathItem, scene: Scene, palette: ResolvedPalette): string {
	const d = item.rings.map((ring) => ringPath(ring, item.closed)).join('');
	if (!d) return '';
	const fill = item.fill ? palette[item.fill] : 'none';
	const stroke = item.stroke ? strokeAttributes(item.stroke, scene, palette) : '';
	return `<path data-id="${item.id}" d="${d}" fill="${fill}" fill-rule="nonzero"${stroke}/>`;
}

/** Each mark in order (body, shade, lines), so later marks cover earlier ones. */
function marksToSvg(item: MarksItem, scene: Scene, palette: ResolvedPalette): string {
	const styles = item.styles.map((style) => {
		return {
			fill: palette[style.fill],
			shade: palette[style.shadeFill],
			lines: strokeAttributes(style.stroke, scene, palette),
		};
	});
	const parts = item.marks.map((mark) => {
		const style = styles[mark.style];
		if (!style) return '';
		const faces = (mark.shade ?? []).map((face) => ringPath(face, true)).join('');
		const strokes = mark.lines.map((line) => ringPath(line, false)).join('');
		return [
			mark.body ? `<path d="${ringPath(mark.body, true)}" fill="${style.fill}"/>` : '',
			faces ? `<path d="${faces}" fill="${style.shade}"/>` : '',
			strokes ? `<path d="${strokes}" fill="none"${style.lines}/>` : '',
		].join('');
	});
	return `<g data-id="${item.id}">${parts.join('')}</g>`;
}

function rgb(hex: string): [number, number, number] {
	const value = Number.parseInt(hex.slice(1), HEX_RADIX);
	return [(value >> 16) & BYTE_MAX, (value >> 8) & BYTE_MAX, value & BYTE_MAX];
}

/** The tone as an embedded image, clipped to its rings so its edges stay vector-crisp. */
function rasterToSvg(item: RasterItem, palette: ResolvedPalette, index: number): string {
	const [r, g, b] = rgb(palette[item.color]);
	const pixels = new Uint8Array(item.width * item.height * CHANNELS);
	item.coverage.forEach((coverage, k) => {
		pixels[k * CHANNELS] = r;
		pixels[k * CHANNELS + 1] = g;
		pixels[k * CHANNELS + 2] = b;
		pixels[k * CHANNELS + 3] = Math.round(coverage * item.opacity);
	});
	const clip = item.clip.map((ring) => ringPath(ring, true)).join('');
	if (!clip) return '';
	const id = `clip-${index}`;
	const { minX, minY, maxX, maxY } = item.bounds;
	const href = `data:image/png;base64,${base64(encodePng(item.width, item.height, pixels))}`;
	return `<clipPath id="${id}"><path d="${clip}" clip-rule="nonzero"/></clipPath><image data-id="${item.id}" x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" preserveAspectRatio="none" clip-path="url(#${id})" href="${href}"/>`;
}

function itemToSvg(item: SceneItem, scene: Scene, palette: ResolvedPalette, index: number): string {
	switch (item.kind) {
		case 'path':
			return pathToSvg(item, scene, palette);
		case 'marks':
			return marksToSvg(item, scene, palette);
		case 'raster':
			return rasterToSvg(item, palette, index);
	}
}

/** Serializes a scene as SVG at its design scale (1 user unit = 1 world meter). */
export function sceneToSvg(scene: Scene, palette: ResolvedPalette): string {
	const { minX, minY, maxX, maxY } = scene.extent;
	const widthMm = (maxX - minX) / scene.metersPerMm;
	const heightMm = (maxY - minY) / scene.metersPerMm;
	const body = sortByLayer(scene.items)
		.map((item, index) => itemToSvg(item, scene, palette, index))
		.join('');
	const background = `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${palette.water}"/>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}">${background}${body}</svg>`;
}

export function pixelsForMm(mm: number, dpi: number): number {
	return (mm / MM_PER_INCH) * dpi;
}
