// Labels: names set on the map, drawn over everything else and never hidden by the ground (PLAN
// D80). Each glyph is a quad over its distance field in one atlas: ink where the field crosses
// its middle, a halo a little further out, crisp at any magnification. Every label's halo is
// drawn before any ink, so no glyph's halo covers another's ink. A name too small to read on
// screen fades out; colors are uniforms, so another palette uploads nothing. Seen from afar, the
// map shows its overview in place of its names as set: the two are drawn together, each glyph
// told which it belongs to, and a uniform fades one into the other as the view is magnified. A
// name that comes or goes by itself fades too. Its glyphs hold the moment it began, so a fade
// builds no triangles.
import {
	type Bounds,
	type ColorRole,
	GLYPH_STRIDE,
	HALO_REACH_OF_EM,
	haloReachM,
	type LabelItem,
} from '@map/scene';
import { type Face, type FaceId, type FaceSet, type GlyphField, glyphField } from '@map/text';
import {
	BufferImageSource,
	Container,
	Geometry,
	GlProgram,
	Mesh,
	Shader,
	UniformGroup,
} from 'pixi.js';
import { rgb } from './color';

/** A glyph's field is drawn this many pixels to the em: magnified, its corners stay sharp. */
export const FIELD_EM_PX = 64;
/** The field reaches this far past the ink, in field pixels: as far as any halo is drawn. */
export const FIELD_SPREAD_PX = FIELD_EM_PX * HALO_REACH_OF_EM;
const ATLAS_WIDTH_PX = 1024;
const ATLAS_FIRST_HEIGHT_PX = 256;
/** Fields in the atlas stand this far apart, so filtering never reads a neighbor. */
const ATLAS_GAP_PX = 1;
/**
 * How tall a label's capitals must stand on screen, in CSS pixels, to be drawn: from `fromPx` it
 * fades in, and from `fullPx` it is drawn whole.
 */
export interface Legibility {
	fromPx: number;
	fullPx: number;
}
/** A name is drawn once it can be read. */
export const LABEL_LEGIBILITY = { fromPx: 4, fullPx: 5 } as const satisfies Legibility;
/** Words drawn whole at any size, as a print shows them however small it is. */
export const EVERY_SIZE: Legibility = { fromPx: -1, fullPx: 0 };
/** A label made larger than it is set, so that it can be read from afar. */
export interface HeldLabel extends LabelItem {
	/**
	 * It was made for a view of this many CSS pixels to a meter. Closer than that it keeps its size on
	 * screen, until it is down to `least` of itself, which is the size it is set at.
	 */
	held?: { pixelsPerMeter: number; least: number };
}
/** How a label is held that is drawn at the size it is set at. */
const AS_SET = { pixelsPerMeter: 0, least: 1 } as const;
/** Which of the map's two sets of names a glyph is drawn in: the names as set, both, or the overview alone. */
const SET_ALONE = 0;
const IN_BOTH = 1;
const OVERVIEW_ALONE = 2;
const HALF = 0.5;
/** What a glyph says of its label: it stays as it is, it is coming, or it is going. */
const STAYS = 0;
const COMES = 1;
const GOES = -1;
/** What each corner of a glyph says of its label's fade: when it began, and which way it goes. */
const FADE_NUMBERS = 2;
/** What it says of its label's size: the point the label is drawn about, and how it is held there. */
const HOLD_NUMBERS = 4;
/** How many colors one draw of labels tells apart: the roles names are set in. */
const COLOR_SLOTS = 8;
/** Where a field does not change across a pixel, its edge is taken as this sharp: nothing is divided by nothing. */
const LEAST_FIELD_STEP = 1e-4;
const RGB = 3;
/** What each corner of a glyph says of its label: its ink's and its halo's color slots, and how far the halo reaches. */
const STYLE_NUMBERS = 3;
const VERTICES_PER_GLYPH = 4;
const INDICES_PER_GLYPH = 6;
const HALO_PASS = 0;
const INK_PASS = 1;

const COLOR_UNIFORMS = Array.from({ length: COLOR_SLOTS }, (_, slot) => `uColor${slot}`);

const VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUv;
in vec3 aStyle;
in float aCap;
in float aSet;
in vec2 aFade;
in vec4 aHold;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uPixelsPerLocal;
uniform vec2 uLegible;
uniform float uOverview;
uniform float uSinceBuiltMs;
uniform float uFadeMs;
${COLOR_UNIFORMS.map((name) => `uniform vec3 ${name};`).join('\n')}
out vec2 vUv;
out vec3 vInk;
out vec3 vHalo;
out float vHaloField;
out float vShown;

vec3 slot(float which) {
	int index = int(which + 0.5);
	${COLOR_UNIFORMS.map((name, slot) => `if (index == ${slot}) return ${name};`).join('\n\t')}
	return uColor0;
}

void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	float size = max(aHold.z / uPixelsPerLocal, aHold.w);
	vec2 at = aHold.xy + (aPosition - aHold.xy) * size;
	gl_Position = vec4((mvp * vec3(at, 1.0)).xy, 0.0, 1.0);
	vUv = aUv;
	vInk = slot(aStyle.x);
	vHalo = slot(aStyle.y);
	vHaloField = aStyle.z;
	float legible = clamp((aCap * size * uPixelsPerLocal - uLegible.x) / (uLegible.y - uLegible.x), 0.0, 1.0);
	float faded = clamp((uSinceBuiltMs - aFade.x) / uFadeMs, 0.0, 1.0);
	float present = aFade.y > ${HALF} ? faded : aFade.y < -${HALF} ? 1.0 - faded : 1.0;
	float asSet = aSet < ${IN_BOTH + HALF} ? (1.0 - uOverview) * present : 0.0;
	float inOverview = aSet > ${SET_ALONE + HALF} ? uOverview : 0.0;
	vShown = legible * (asSet + inOverview);
	// A glyph that does not show is moved out of view, so none of its pixels are drawn.
	if (vShown <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vInk;
in vec3 vHalo;
in float vHaloField;
in float vShown;
uniform sampler2D uAtlas;
uniform float uSpread;
uniform float uPass;
out vec4 finalColor;

void main() {
	// How far inside the glyph's outline this pixel lies, in field pixels.
	float inside = (texture(uAtlas, vUv).r - 0.5) * 2.0 * uSpread;
	float pixel = max(fwidth(inside), ${LEAST_FIELD_STEP});
	bool halo = uPass < 0.5;
	// The field reaches only so far past the ink: a halo wider than that ends a pixel inside
	// where it does, never at the edge of the glyph's square, where a small name stood in boxes.
	float reached = clamp((inside + uSpread) / pixel - 0.5, 0.0, 1.0);
	float cover = halo
		? clamp((inside + vHaloField) / pixel + 0.5, 0.0, 1.0) * reached
		: clamp(inside / pixel + 0.5, 0.0, 1.0);
	float alpha = cover * vShown;
	finalColor = vec4((halo ? vHalo : vInk) * alpha, alpha);
}`;

/** Where a glyph's field lies in the atlas, in atlas pixels, and where its grid lies from the glyph's origin. */
interface Placed {
	x: number;
	y: number;
	width: number;
	height: number;
	left: number;
	top: number;
}

const fieldsMade = new WeakMap<Face, Map<number, GlyphField>>();

/**
 * A glyph's field, worked out once and shared. It takes about half a millisecond, and every layer of
 * labels has its own atlas that needs it.
 */
function fieldOf(face: Face, glyph: number): GlyphField {
	let made = fieldsMade.get(face);
	if (!made) {
		made = new Map();
		fieldsMade.set(face, made);
	}
	let field = made.get(glyph);
	if (!field) {
		field = glyphField(face.contours(glyph), FIELD_EM_PX / face.unitsPerEm, FIELD_SPREAD_PX);
		made.set(glyph, field);
	}
	return field;
}

/** Every glyph's field drawn so far, packed in rows into one single-channel texture that grows. */
class GlyphAtlas {
	private data = new Uint8Array(ATLAS_WIDTH_PX * ATLAS_FIRST_HEIGHT_PX);
	private height = ATLAS_FIRST_HEIGHT_PX;
	private readonly placed = new Map<string, Placed | undefined>();
	private rowY = 0;
	private rowX = 0;
	private rowHeight = 0;
	private changed = false;
	source = this.makeSource();
	/** How many glyph fields were drawn, in all: each is drawn once. */
	drawn = 0;

	private makeSource(): BufferImageSource {
		return new BufferImageSource({
			resource: this.data,
			width: ATLAS_WIDTH_PX,
			height: this.height,
			format: 'r8unorm',
			alphaMode: 'no-premultiply-alpha',
			scaleMode: 'linear',
			addressMode: 'clamp-to-edge',
		});
	}

	/** A glyph's field in the atlas, drawn the first time it is asked for; none for a glyph with no ink. */
	field(face: Face, glyph: number): Placed | undefined {
		const key = `${face.id}/${glyph}`;
		if (this.placed.has(key)) return this.placed.get(key);
		const field = fieldOf(face, glyph);
		this.drawn += 1;
		if (field.width === 0) {
			this.placed.set(key, undefined);
			return undefined;
		}
		if (this.rowX + field.width > ATLAS_WIDTH_PX) {
			this.rowY += this.rowHeight + ATLAS_GAP_PX;
			this.rowX = 0;
			this.rowHeight = 0;
		}
		while (this.rowY + field.height > this.height) this.grow();
		for (let row = 0; row < field.height; row++) {
			this.data.set(
				field.data.subarray(row * field.width, (row + 1) * field.width),
				(this.rowY + row) * ATLAS_WIDTH_PX + this.rowX,
			);
		}
		const placed = { x: this.rowX, y: this.rowY, ...field };
		this.placed.set(key, placed);
		this.rowX += field.width + ATLAS_GAP_PX;
		this.rowHeight = Math.max(this.rowHeight, field.height);
		this.changed = true;
		return placed;
	}

	private grow(): void {
		const data = new Uint8Array(ATLAS_WIDTH_PX * this.height * 2);
		data.set(this.data);
		this.data = data;
		this.height *= 2;
		this.source.destroy();
		this.source = this.makeSource();
		this.changed = false;
	}

	/** Sends what was drawn since the last time to the GPU; says whether the texture is another. */
	upload(): void {
		if (!this.changed) return;
		this.source.update();
		this.changed = false;
	}

	/** Where an atlas pixel lies in texture coordinates. */
	u(x: number): number {
		return x / ATLAS_WIDTH_PX;
	}

	v(y: number): number {
		return y / this.height;
	}

	destroy(): void {
		this.source.destroy();
	}
}

/** Where on the page a label is drawn about, in world meters: its ground, lifted by the tilt. */
export function labelAnchor(
	{ x, y, heightM }: LabelItem,
	liftPerM: number,
): { x: number; y: number } {
	return { x, y: y - heightM * liftPerM };
}

/**
 * Whether a point of the page lies on a label: inside the ink of one of its glyphs, or the
 * halo round it, each glyph read in its own frame, turned the way it runs.
 */
export function labelCovers(
	label: LabelItem,
	face: Face | undefined,
	liftPerM: number,
	page: { x: number; y: number },
): boolean {
	if (!face) return false;
	const anchor = labelAnchor(label, liftPerM);
	const { bounds, glyphs } = label;
	if (
		page.x < anchor.x + bounds.minX ||
		page.x > anchor.x + bounds.maxX ||
		page.y < anchor.y + bounds.minY ||
		page.y > anchor.y + bounds.maxY
	) {
		return false;
	}
	const scale = label.emM / face.unitsPerEm;
	const halo = label.halo?.widthM ?? 0;
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		const ink = face.box(glyphs[at] ?? 0);
		if (ink.maxX <= ink.minX) continue;
		const dx = page.x - (anchor.x + (glyphs[at + 1] ?? 0));
		const dy = page.y - (anchor.y + (glyphs[at + 2] ?? 0));
		const ux = glyphs[at + 3] ?? 1;
		const uy = glyphs[at + 4] ?? 0;
		const along = dx * ux + dy * uy;
		const down = dy * ux - dx * uy;
		if (
			along >= ink.minX * scale - halo &&
			along <= ink.maxX * scale + halo &&
			down >= -ink.maxY * scale - halo &&
			down <= -ink.minY * scale + halo
		) {
			return true;
		}
	}
	return false;
}

/** How tall a label's capitals stand on the ground, in meters. */
export function labelCapM(label: Pick<LabelItem, 'emM'>, face: Face): number {
	return (label.emM * face.capHeight) / face.unitsPerEm;
}

/**
 * How strongly a label is drawn at a magnification, from 0 to 1, by how tall its capitals stand
 * on screen: what can be read is drawn, and what is drawn can be pointed at.
 */
export function labelShown(
	label: LabelItem,
	face: Face | undefined,
	pixelsPerMeter: number,
): number {
	if (!face) return 0;
	const capPx = labelCapM(label, face) * pixelsPerMeter;
	const { fromPx, fullPx } = LABEL_LEGIBILITY;
	return Math.min(1, Math.max(0, (capPx - fromPx) / (fullPx - fromPx)));
}

/** The color roles that labels and their halos are drawn in, each once. */
function rolesOf(labels: readonly LabelItem[]): ColorRole[] {
	return [...new Set(labels.flatMap(({ color, halo }) => [color, ...(halo ? [halo.color] : [])]))];
}

/**
 * Labels in as few layers as keep each over those before it that it overlaps: labels that lie clear
 * of each other are all in one.
 */
function layersOf<T extends { label: LabelItem }>(drawn: readonly T[], liftPerM: number): T[][] {
	const layers: T[][] = [];
	const boxes: { box: Bounds; layer: number }[] = [];
	for (const each of drawn) {
		const { x, y } = labelAnchor(each.label, liftPerM);
		const { minX, minY, maxX, maxY } = each.label.bounds;
		const box = { minX: x + minX, minY: y + minY, maxX: x + maxX, maxY: y + maxY };
		let layer = 0;
		for (const other of boxes) {
			const { box: under } = other;
			const overlaps =
				box.minX < under.maxX &&
				box.maxX > under.minX &&
				box.minY < under.maxY &&
				box.maxY > under.minY;
			if (overlaps) layer = Math.max(layer, other.layer + 1);
		}
		boxes.push({ box, layer });
		const own = layers[layer];
		if (own) own.push(each);
		else layers[layer] = [each];
	}
	return layers;
}

/** A label that is coming or going. */
interface Fade {
	label: HeldLabel;
	way: typeof COMES | typeof GOES;
	/** When its fade began. */
	fromMs: number;
}

/** A label as it is drawn: which of the map's two sets of names it is in, and its fade while it has one. */
interface Drawn {
	label: HeldLabel;
	set: number;
	fade?: Fade;
}

/** Draws a scene's labels: one mesh for every halo, then one for every glyph's ink, a pair to each layer. */
export class LabelRenderer {
	readonly container = new Container();
	private readonly program = GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'labels' });
	private readonly atlas = new GlyphAtlas();
	private readonly colors = new UniformGroup(
		Object.fromEntries(
			COLOR_UNIFORMS.map((name) => [
				name,
				{ value: new Float32Array(RGB), type: 'vec3<f32>' as const },
			]),
		),
	);
	private readonly view = new UniformGroup({
		uPixelsPerLocal: { value: 0, type: 'f32' },
		uLegible: {
			value: new Float32Array([LABEL_LEGIBILITY.fromPx, LABEL_LEGIBILITY.fullPx]),
			type: 'vec2<f32>',
		},
		uSpread: { value: FIELD_SPREAD_PX, type: 'f32' },
		uOverview: { value: 0, type: 'f32' },
		uSinceBuiltMs: { value: 0, type: 'f32' },
		uFadeMs: { value: 1, type: 'f32' },
	});
	private readonly passes = [HALO_PASS, INK_PASS].map(
		(pass) => new UniformGroup({ uPass: { value: pass, type: 'f32' } }),
	);
	private faces: FaceSet = new Map();
	private meshes: Mesh<Geometry, Shader>[] = [];
	/** What the meshes were built from: the same again builds nothing. */
	private built = '';
	/** The labels last given, by id, but for the overview's. */
	private given: ReadonlyMap<string, HeldLabel> = new Map();
	/** The labels coming and going, by id. */
	private readonly fades = new Map<string, Fade>();
	/** How long a fade takes. The shader divides by it, so it is never 0. */
	private fadeMs = 1;
	private builtAtMs = 0;
	/** The color role each slot holds. */
	private slots: ColorRole[] = [];
	/** How many times the labels' triangles were built, in all. */
	builds = 0;

	/**
	 * `stacked` labels may lie over each other: each is then drawn whole over those before it, its halo
	 * covering their letters. Otherwise every halo lies under all the letters.
	 */
	constructor(
		{ fromPx, fullPx }: Legibility = LABEL_LEGIBILITY,
		private readonly stacked = false,
	) {
		this.view.uniforms.uLegible = new Float32Array([fromPx, fullPx]);
	}

	/** How many glyph fields have been drawn into the atlas, in all. */
	get fieldsDrawn(): number {
		return this.atlas.drawn;
	}

	setFaces(faces: FaceSet): void {
		this.faces = faces;
		this.built = '';
	}

	/** How many CSS pixels a local unit spans on screen: what tells a name too small to read. */
	setScale(pixelsPerLocal: number): void {
		this.view.uniforms.uPixelsPerLocal = pixelsPerLocal;
		this.view.update();
	}

	/** How far the overview has taken the place of the names as set, from 0 to 1. */
	setOverview(share: number): void {
		this.view.uniforms.uOverview = share;
		this.view.update();
	}

	/** Fades the labels that come and go as far as they are at `nowMs`. Says whether any has further to go. */
	fadeTo(nowMs: number): boolean {
		if (this.fades.size === 0) return false;
		this.view.uniforms.uSinceBuiltMs = nowMs - this.builtAtMs;
		this.view.update();
		for (const { fromMs } of this.fades.values()) {
			if (nowMs < fromMs + this.fadeMs) return true;
		}
		this.fades.clear();
		return false;
	}

	/**
	 * Notes which labels come and which go, each over `fadeMs`, or at once where that is 0. One that
	 * turns back before it is through goes on from as strong as it is.
	 */
	private noteChanges(labels: readonly HeldLabel[], fadeMs: number, nowMs: number): void {
		const given = new Map(labels.map((label) => [label.id, label]));
		for (const [id, { fromMs }] of this.fades) {
			if (nowMs >= fromMs + this.fadeMs) this.fades.delete(id);
		}
		const change = (label: HeldLabel, way: Fade['way']) => {
			const before = this.fades.get(label.id);
			this.fades.delete(label.id);
			if (fadeMs === 0) return;
			const left = before ? 1 - (nowMs - before.fromMs) / this.fadeMs : 0;
			this.fades.set(label.id, { label, way, fromMs: nowMs - left * fadeMs });
		};
		for (const label of labels) if (!this.given.has(label.id)) change(label, COMES);
		for (const [id, label] of this.given) if (!given.has(id)) change(label, GOES);
		if (fadeMs > 0) this.fadeMs = fadeMs;
		this.given = given;
	}

	/**
	 * Draws labels about their ground, lifted by the tilt, in local units of `unitM` meters about
	 * `origin`, leaving out the labels of the `hidden` names, by the ids of their entities: the
	 * names as set, and those the overview shows in their place. A name the overview sets just
	 * as it is set is drawn once, in both. Labels, tilt, origin and what is hidden the same as
	 * last time build nothing; the colors are set either way. A label that was not drawn last time
	 * takes `fadeMs` to come, and one that is no longer given takes as long to go.
	 */
	draw(
		labels: readonly HeldLabel[],
		liftPerM: number,
		origin: { x: number; y: number },
		unitM: number,
		palette: Readonly<Record<ColorRole, string>>,
		hidden: ReadonlySet<string>,
		overview: readonly LabelItem[] = [],
		fadeMs = 0,
	): void {
		const roles = rolesOf([...labels, ...overview]);
		const key = [
			liftPerM,
			origin.x,
			origin.y,
			unitM,
			roles.join(','),
			[...hidden].sort().join(','),
			...labels.map(({ id, key: drawn }) => `${id}:${drawn}`),
			'overview',
			...overview.map(({ id, key: drawn }) => `${id}:${drawn}`),
		].join('|');
		if (key !== this.built) {
			this.built = key;
			this.builtAtMs = performance.now();
			this.noteChanges(labels, fadeMs, this.builtAtMs);
			this.view.uniforms.uSinceBuiltMs = 0;
			this.view.uniforms.uFadeMs = this.fadeMs;
			this.view.update();
			const going = [...this.fades.values()].filter(({ way }) => way === GOES);
			this.slots = rolesOf([...labels, ...overview, ...going.map(({ label }) => label)]).slice(
				0,
				COLOR_SLOTS,
			);
			const shown = ({ provenance }: LabelItem) => !hidden.has(provenance[0] ?? '');
			const far = new Map(overview.filter(shown).map((label) => [label.id, label]));
			const inBoth = new Set(
				labels.filter((label) => far.get(label.id)?.key === label.key).map(({ id }) => id),
			);
			const drawn: Drawn[] = [
				...going
					.filter(({ label }) => shown(label))
					.map((fade) => ({ label: fade.label, set: SET_ALONE, fade })),
				...labels.filter(shown).map((label) => ({
					label,
					set: inBoth.has(label.id) ? IN_BOTH : SET_ALONE,
					fade: this.fades.get(label.id),
				})),
				...[...far.values()]
					.filter(({ id }) => !inBoth.has(id))
					.map((label) => ({ label, set: OVERVIEW_ALONE })),
			];
			this.clear();
			this.builds += 1;
			// Every field is in the atlas before any quad says where in it: the atlas may grow.
			for (const { label } of drawn) this.fieldsOf(label);
			this.atlas.upload();
			for (const layer of this.stacked ? layersOf(drawn, liftPerM) : [drawn]) {
				this.build(layer, liftPerM, origin, unitM);
			}
		}
		this.slots.forEach((role, slot) => {
			const name = COLOR_UNIFORMS[slot];
			if (name) this.colors.uniforms[name] = new Float32Array(rgb(palette[role]));
		});
		this.colors.update();
	}

	/** Where each glyph of a label lies in the atlas, drawn there now if it is not yet: none for one with no ink. */
	private fieldsOf(label: LabelItem): (Placed | undefined)[] {
		const face = this.faces.get(label.face as FaceId);
		const placed: (Placed | undefined)[] = [];
		for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
			placed.push(face ? this.atlas.field(face, label.glyphs[at] ?? 0) : undefined);
		}
		return placed;
	}

	private slotOf(role: ColorRole): number {
		return Math.max(0, this.slots.indexOf(role));
	}

	private build(
		drawn: readonly Drawn[],
		liftPerM: number,
		origin: { x: number; y: number },
		unitM: number,
	): void {
		const fields = drawn.map(({ label }) => this.fieldsOf(label));
		const glyphs = fields.reduce((sum, placed) => sum + placed.filter(Boolean).length, 0);
		if (glyphs === 0) return;
		const positions = new Float32Array(glyphs * VERTICES_PER_GLYPH * 2);
		const uvs = new Float32Array(glyphs * VERTICES_PER_GLYPH * 2);
		const styles = new Float32Array(glyphs * VERTICES_PER_GLYPH * STYLE_NUMBERS);
		const caps = new Float32Array(glyphs * VERTICES_PER_GLYPH);
		const sets = new Float32Array(glyphs * VERTICES_PER_GLYPH);
		const fades = new Float32Array(glyphs * VERTICES_PER_GLYPH * FADE_NUMBERS);
		const holds = new Float32Array(glyphs * VERTICES_PER_GLYPH * HOLD_NUMBERS);
		const indices = new Uint32Array(glyphs * INDICES_PER_GLYPH);
		let quad = 0;
		drawn.forEach(({ label, set, fade }, index) => {
			const face = this.faces.get(label.face as FaceId);
			if (!face) return;
			const anchor = labelAnchor(label, liftPerM);
			const fieldM = label.emM / FIELD_EM_PX;
			const haloField = (haloReachM(label) / label.emM) * FIELD_EM_PX;
			const style = [
				this.slotOf(label.color),
				this.slotOf(label.halo?.color ?? label.color),
				haloField,
			];
			const cap = (label.emM * face.capHeight) / face.unitsPerEm / unitM;
			const faded = fade ? [fade.fromMs - this.builtAtMs, fade.way] : [0, STAYS];
			const { pixelsPerMeter, least } = label.held ?? AS_SET;
			const hold = [
				(anchor.x - origin.x) / unitM,
				(anchor.y - origin.y) / unitM,
				pixelsPerMeter * unitM,
				least,
			];
			(fields[index] ?? []).forEach((placed, g) => {
				if (!placed) return;
				const at = g * GLYPH_STRIDE;
				const ox = anchor.x + (label.glyphs[at + 1] ?? 0);
				const oy = anchor.y + (label.glyphs[at + 2] ?? 0);
				const ux = label.glyphs[at + 3] ?? 1;
				const uy = label.glyphs[at + 4] ?? 0;
				const corners = [
					[placed.left, placed.top],
					[placed.left + placed.width, placed.top],
					[placed.left + placed.width, placed.top + placed.height],
					[placed.left, placed.top + placed.height],
				] as const;
				const atlasCorners = [
					[placed.x, placed.y],
					[placed.x + placed.width, placed.y],
					[placed.x + placed.width, placed.y + placed.height],
					[placed.x, placed.y + placed.height],
				] as const;
				corners.forEach(([fx, fy], corner) => {
					// Along the baseline and down from it, in meters, then turned the way it runs.
					const along = fx * fieldM;
					const down = fy * fieldM;
					const vertex = quad * VERTICES_PER_GLYPH + corner;
					positions[vertex * 2] = (ox + along * ux - down * uy - origin.x) / unitM;
					positions[vertex * 2 + 1] = (oy + along * uy + down * ux - origin.y) / unitM;
					const [ax, ay] = atlasCorners[corner] ?? [0, 0];
					uvs[vertex * 2] = this.atlas.u(ax);
					uvs[vertex * 2 + 1] = this.atlas.v(ay);
					styles.set(style, vertex * STYLE_NUMBERS);
					caps[vertex] = cap;
					sets[vertex] = set;
					fades.set(faded, vertex * FADE_NUMBERS);
					holds.set(hold, vertex * HOLD_NUMBERS);
				});
				const first = quad * VERTICES_PER_GLYPH;
				indices.set(
					[first, first + 1, first + 2, first, first + 2, first + 3],
					quad * INDICES_PER_GLYPH,
				);
				quad += 1;
			});
		});
		const geometry = new Geometry({
			attributes: {
				aPosition: positions,
				aUv: uvs,
				aStyle: { buffer: styles, format: 'float32x3' },
				aCap: { buffer: caps, format: 'float32' },
				aSet: { buffer: sets, format: 'float32' },
				aFade: { buffer: fades, format: 'float32x2' },
				aHold: { buffer: holds, format: 'float32x4' },
			},
			indexBuffer: indices,
		});
		const meshes = this.passes.map(
			(pass) =>
				new Mesh({
					geometry,
					shader: new Shader({
						glProgram: this.program,
						resources: { uAtlas: this.atlas.source, colors: this.colors, view: this.view, pass },
					}),
				}),
		);
		this.meshes.push(...meshes);
		this.container.addChild(...meshes);
	}

	private clear(): void {
		// The passes of a layer share one geometry, which goes once they have.
		const geometries = new Set(this.meshes.map(({ geometry }) => geometry));
		for (const mesh of this.meshes) {
			// A mesh leaves its shader alive when it goes, and a shader holds what it binds.
			mesh.shader?.destroy();
			mesh.destroy();
		}
		for (const geometry of geometries) geometry.destroy(true);
		this.meshes = [];
		this.container.removeChildren();
	}

	destroy(): void {
		this.clear();
		this.atlas.destroy();
		this.container.destroy();
	}
}
