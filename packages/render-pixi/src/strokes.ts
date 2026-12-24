// Strokes: the map's lines, and the bands that light them. A stroke is a strip of triangles along
// its length, and the shader works out how much of each pixel the stroke covers. The canvas
// samples a pixel in a few places only. Drawn as plain triangles, the edge of a road came out as a
// string of light and dark flecks where a world is seen whole, as it is a third of a pixel wide
// there. A stroke thinner than a pixel is now evenly faint.
import { Container, Geometry, GlProgram, Mesh, Shader, UniformGroup } from 'pixi.js';
import { bytesOf } from './color';

/**
 * A round end holds as much ink as a square one this share of the stroke's half width long: the
 * area of a half disc over the area of the rectangle around it.
 */
const ROUND_END_SHARE = Math.PI / 4;
/** The strip reaches this many pixels past the stroke, so it holds every pixel the stroke touches. */
const MARGIN_PX = 1;
/**
 * A stroke whose half width is under the first of these many pixels is drawn by the share of a pixel
 * it covers, which is exact for a thin one. Past the second its ends are drawn as true half discs.
 */
const THIN_HALF_PX = [0.5, 1.5] as const;

const glsl = (value: number) => value.toFixed(6);

const VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aOut;
in vec2 aPlace;
in vec3 aSpan;
in vec4 aColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uPixelsPerLocal;
out vec2 vAt;
out float vLength;
out float vHalf;
out vec4 vColor;

void main() {
	vHalf = aSpan.z * uPixelsPerLocal;
	float reach = vHalf + ${glsl(MARGIN_PX)};
	vec2 position = aPosition + aOut * reach / uPixelsPerLocal;
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(position, 1.0)).xy, 0.0, 1.0);
	vAt = vec2(aPlace.x * reach, aSpan.x * uPixelsPerLocal + aPlace.y * reach);
	vLength = aSpan.y * uPixelsPerLocal;
	vColor = aColor;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
// Across the stroke from its middle, and along it from its start, in pixels.
in vec2 vAt;
in float vLength;
in float vHalf;
in vec4 vColor;
out vec4 finalColor;

// How much of the pixel around a place lies between two edges.
float between(float at, float from, float to) {
	return clamp(min(at + 0.5, to) - max(at - 0.5, from), 0.0, 1.0);
}

void main() {
	float end = vHalf * ${glsl(ROUND_END_SHARE)};
	float thin = between(vAt.x, -vHalf, vHalf) * between(vAt.y, -end, vLength + end);
	float past = max(max(-vAt.y, vAt.y - vLength), 0.0);
	float wide = clamp(vHalf + 0.5 - length(vec2(vAt.x, past)), 0.0, 1.0);
	float cover = mix(thin, wide, smoothstep(${THIN_HALF_PX.map(glsl).join(', ')}, vHalf));
	float laid = cover * vColor.a;
	finalColor = vec4(vColor.rgb * laid, laid);
}`;

/** The numbers a corner of a strip is given, in the order they lie in its buffer. */
const LAYOUT = {
	/** The point of the line the corner stands beside. */
	aPosition: { size: 2, format: 'float32x2' },
	/** Which way from there it stands, for each pixel the strip reaches. */
	aOut: { size: 2, format: 'float32x2' },
	/** Its side of the line, -1 or 1, and which end it stands past: -1 the start, 1 the end, 0 neither. */
	aPlace: { size: 2, format: 'float32x2' },
	/** How far along the stroke it stands, how long the stroke is, and half its width. */
	aSpan: { size: 3, format: 'float32x3' },
	aColor: { size: 1, format: 'unorm8x4' },
} as const;
const STRIDE = Object.values(LAYOUT).reduce((sum, { size }) => sum + size, 0);
const BYTES_PER_NUMBER = Float32Array.BYTES_PER_ELEMENT;
const FIRST_CORNERS = 256;
/**
 * Where a line turns by more than this (the cosine of the turn), its strip ends in a round and the
 * next begins in one. The corner of a single strip would reach far out past so sharp a turn.
 */
const SHARPEST_TURN = 0.5;
/** A stroke counts as running on this far past an end that is cut, in local units, so it stays as strong up to the cut. */
const PAST_CUT = 1e4;

/** How an end of a stroke is drawn: round, or cut square. */
export type StrokeEnd = 'round' | 'cut';

/** What a stroke is drawn with: its width in local units, its color as Pixi takes it, and how strongly it is laid, from 0 to 1. */
export interface StrokePen {
	width: number;
	color: number;
	opacity: number;
}

/** What every stroke of a renderer is drawn with. */
export class StrokeInk {
	private readonly view = new UniformGroup({ uPixelsPerLocal: { value: 1, type: 'f32' } });
	readonly shader = new Shader({
		glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'strokes' }),
		resources: { view: this.view },
	});

	/** How many of the canvas's own pixels a local unit spans. */
	setScale(pixelsPerLocal: number): void {
		this.view.uniforms.uPixelsPerLocal = pixelsPerLocal;
		this.view.update();
	}

	destroy(): void {
		this.shader.destroy();
	}
}

/** The points of a line in turn, without those that repeat the one before. */
function distinct(points: ArrayLike<number>): { xs: number[]; ys: number[] } {
	const xs: number[] = [];
	const ys: number[] = [];
	for (let k = 0; k + 1 < points.length; k += 2) {
		const x = points[k] ?? 0;
		const y = points[k + 1] ?? 0;
		if (xs.length > 0 && x === xs.at(-1) && y === ys.at(-1)) continue;
		xs.push(x);
		ys.push(y);
	}
	return { xs, ys };
}

/** One drawing of many strokes, each over those added before it. */
export class StrokeDrawing extends Container {
	#numbers = new Float32Array(FIRST_CORNERS * STRIDE);
	/** The same memory as `#numbers`: a color is four bytes of it. */
	#colors = new Uint32Array(this.#numbers.buffer);
	#corners = 0;
	#indices: number[] = [];
	#mesh: Mesh<Geometry, Shader> | undefined;

	constructor(private readonly ink: StrokeInk) {
		super();
	}

	/** Adds a line through points, given as x, y pairs in local units. A single point is a dot. */
	line(
		points: ArrayLike<number>,
		pen: StrokePen,
		{ start, end }: { start: StrokeEnd; end: StrokeEnd } = { start: 'round', end: 'round' },
	): void {
		const { xs, ys } = distinct(points);
		const last = xs.length - 1;
		if (last < 0) return;
		const stretches = Array.from({ length: last }, (_, k) => {
			const x = (xs[k + 1] ?? 0) - (xs[k] ?? 0);
			const y = (ys[k + 1] ?? 0) - (ys[k] ?? 0);
			const length = Math.hypot(x, y);
			return { x: x / length, y: y / length, length };
		});
		if (last === 0) {
			xs.push(xs[0] ?? 0);
			ys.push(ys[0] ?? 0);
			stretches.push({ x: 1, y: 0, length: 0 });
		}
		let from = 0;
		for (let k = 1; k <= stretches.length; k++) {
			const before = stretches[k - 1];
			const after = stretches[k];
			if (before && after && before.x * after.x + before.y * after.y >= SHARPEST_TURN) continue;
			this.#strip(xs, ys, stretches, from, k, pen, {
				start: from === 0 ? start : 'round',
				end: after ? 'round' : end,
			});
			from = k;
		}
	}

	/** Adds a convex polygon to a stroke drawn with this pen, as strong as the stroke is along its middle. */
	polygon(points: ArrayLike<number>, pen: StrokePen): void {
		const first = this.#corners;
		const corners = Math.floor(points.length / 2);
		for (let k = 0; k < corners; k++) {
			const x = points[k * 2] ?? 0;
			const y = points[k * 2 + 1] ?? 0;
			this.#corner([x, y, 0, 0, 0, 0, PAST_CUT, PAST_CUT * 2], pen);
		}
		for (let k = 1; k + 1 < corners; k++) this.#indices.push(first, first + k, first + k + 1);
	}

	/** Shows what was added since the drawing was last cleared. */
	finish(): void {
		if (this.#corners === 0) return;
		const buffer = this.#numbers.slice(0, this.#corners * STRIDE);
		const stride = STRIDE * BYTES_PER_NUMBER;
		let offset = 0;
		const attributes = Object.fromEntries(
			Object.entries(LAYOUT).map(([name, { size, format }]) => {
				const attribute = { buffer, format, stride, offset };
				offset += size * BYTES_PER_NUMBER;
				return [name, attribute];
			}),
		);
		const geometry = new Geometry({ attributes, indexBuffer: new Uint32Array(this.#indices) });
		this.#mesh = new Mesh({ geometry, shader: this.ink.shader });
		this.addChild(this.#mesh);
		this.#corners = 0;
		this.#indices = [];
	}

	/** Takes away every stroke. */
	clear(): void {
		this.#corners = 0;
		this.#indices = [];
		// A mesh leaves its geometry alive when it goes. The shader is every drawing's, and stays.
		const geometry = this.#mesh?.geometry;
		this.#mesh?.destroy();
		geometry?.destroy(true);
		this.#mesh = undefined;
	}

	override destroy(): void {
		this.clear();
		super.destroy();
	}

	/** Adds the strip along a line from one of its points to another, with two corners at each point. */
	#strip(
		xs: readonly number[],
		ys: readonly number[],
		stretches: readonly { x: number; y: number; length: number }[],
		from: number,
		to: number,
		pen: StrokePen,
		ends: { start: StrokeEnd; end: StrokeEnd },
	): void {
		const first = this.#corners;
		let along = ends.start === 'cut' ? PAST_CUT : 0;
		let length = along + (ends.end === 'cut' ? PAST_CUT : 0);
		for (let k = from; k < to; k++) length += stretches[k]?.length ?? 0;
		for (let k = from; k <= to; k++) {
			const before = stretches[k === from ? k : k - 1] ?? { x: 1, y: 0, length: 0 };
			const after = stretches[k === to ? k - 1 : k] ?? before;
			// Out along the line that halves the turn, as far as keeps both sides of the strip straight.
			const share = 1 + before.x * after.x + before.y * after.y;
			const outX = -(before.y + after.y) / share;
			const outY = (before.x + after.x) / share;
			const pair = (past: number) => {
				for (const side of [-1, 1]) {
					this.#corner(
						[
							xs[k] ?? 0,
							ys[k] ?? 0,
							outX * side + after.x * past,
							outY * side + after.y * past,
							side,
							past,
							along,
							length,
						],
						pen,
					);
				}
			};
			if (k === from && ends.start === 'round') pair(-1);
			pair(0);
			if (k === to && ends.end === 'round') pair(1);
			along += k < to ? after.length : 0;
		}
		for (let at = first; at + 3 < this.#corners; at += 2) {
			this.#indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
		}
	}

	/** Adds a corner: its numbers in the order of `LAYOUT`, then what the pen gives it. */
	#corner(numbers: readonly number[], { width, color, opacity }: StrokePen): void {
		const at = this.#corners * STRIDE;
		if (at + STRIDE > this.#numbers.length) {
			const grown = new Float32Array(this.#numbers.length * 2);
			grown.set(this.#numbers);
			this.#numbers = grown;
			this.#colors = new Uint32Array(grown.buffer);
		}
		this.#numbers.set(numbers, at);
		this.#numbers[at + numbers.length] = width / 2;
		this.#colors[at + numbers.length + 1] = bytesOf(color, opacity);
		this.#corners += 1;
	}
}
