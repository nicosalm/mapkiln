// The alignment grid as dots: one quad over the world, whose fragment shader lights each pixel
// within a dot's radius of a crossing of any level. Built as a circle each, the dots on screen
// were rebuilt on every frame the view moved and cost about 10 ms a frame; this costs a few
// uniforms.
import type { Bounds } from '@map/scene';
import { Geometry, GlProgram, Mesh, Shader, UniformGroup } from 'pixi.js';
import { rgbOf } from './color';

/** The most levels drawn at once; the coarsest are kept. Levels fade in over a span of 2.5 times, so three is the most given. */
export const DOT_GRID_LEVELS = 4;

export interface DotGridSpec {
	/** Finest first, each spacing dividing the next: a crossing's dot is as strong as its coarsest level's. */
	levels: readonly { spacingM: number; alpha: number }[];
	/** Dots stand at crossings inside it. */
	extent: Bounds;
	color: number;
	radiusPx: number;
}

const CORNERS = 4;
const XY = 2;
const RGB = 3;
const EXTENT = 4;
/** Which side each corner of the quad lies on, round it from the top left. */
const CORNER_RIGHT = [false, true, true, false];
const CORNER_LOW = [false, false, true, true];
const LEVEL_UNIFORMS = Array.from({ length: DOT_GRID_LEVELS }, (_, index) => `uLevel${index}`);

const VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aGround;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vGround;

void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vGround = aGround;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vGround;
uniform vec3 uColor;
uniform float uPixelsPerMeter;
uniform float uRadiusPx;
uniform vec4 uExtent;
${LEVEL_UNIFORMS.map((name) => `uniform vec2 ${name};`).join('\n')}
out vec4 finalColor;

// How much of this pixel the dot at the nearest crossing of a level (spacing, alpha) covers.
float lit(vec2 level, float pixelPx) {
	if (level.y <= 0.0) return 0.0;
	vec2 crossing = level.x * round(vGround / level.x);
	if (any(lessThan(crossing, uExtent.xy)) || any(greaterThan(crossing, uExtent.zw))) return 0.0;
	float awayPx = length(vGround - crossing) * uPixelsPerMeter;
	return clamp((uRadiusPx - awayPx) / pixelPx + 0.5, 0.0, 1.0) * level.y;
}

void main() {
	float pixelPx = max(fwidth(vGround.x), fwidth(vGround.y)) * uPixelsPerMeter;
	float alpha = 0.0;
	${LEVEL_UNIFORMS.map((name) => `alpha = max(alpha, lit(${name}, pixelPx));`).join('\n\t')}
	finalColor = vec4(uColor * alpha, alpha);
}`;

export class DotGrid {
	readonly mesh: Mesh<Geometry, Shader>;
	/** The quad's corners in the renderer's local units, and on the ground about a crossing. */
	private readonly positions = new Float32Array(CORNERS * XY);
	private readonly ground = new Float32Array(CORNERS * XY);
	private readonly color = new Float32Array(RGB);
	private readonly extent = new Float32Array(EXTENT);
	private readonly levels = LEVEL_UNIFORMS.map(() => new Float32Array(XY));
	private readonly uniforms = new UniformGroup({
		uColor: { value: this.color, type: 'vec3<f32>' },
		uPixelsPerMeter: { value: 0, type: 'f32' },
		uRadiusPx: { value: 0, type: 'f32' },
		uExtent: { value: this.extent, type: 'vec4<f32>' },
		...Object.fromEntries(
			LEVEL_UNIFORMS.map((name, index) => [
				name,
				{ value: this.levels[index] ?? new Float32Array(XY), type: 'vec2<f32>' as const },
			]),
		),
	});

	constructor() {
		const geometry = new Geometry({
			attributes: { aPosition: this.positions, aGround: this.ground },
			indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
		});
		this.mesh = new Mesh({
			geometry,
			shader: new Shader({
				glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'dot-grid' }),
				resources: { grid: this.uniforms },
			}),
		});
		this.mesh.visible = false;
	}

	/**
	 * Draws the dots in local units of `unitM` meters about `origin`, or none. The ground is read
	 * about a crossing near the origin, so float32 stays precise on continental worlds.
	 */
	draw(
		spec: DotGridSpec | undefined,
		pixelsPerMeter: number,
		origin: { x: number; y: number },
		unitM: number,
	): void {
		const first = spec ? Math.max(0, spec.levels.length - DOT_GRID_LEVELS) : 0;
		const coarsest = spec?.levels.at(-1);
		this.mesh.visible = coarsest !== undefined;
		if (!spec || !coarsest) return;
		const anchorX = Math.round(origin.x / coarsest.spacingM) * coarsest.spacingM;
		const anchorY = Math.round(origin.y / coarsest.spacingM) * coarsest.spacingM;
		// Past the extent by a dot's radius, so a dot on its edge is drawn whole.
		const padM = spec.radiusPx / pixelsPerMeter;
		const { minX, minY, maxX, maxY } = spec.extent;
		for (let corner = 0; corner < CORNERS; corner++) {
			const x = CORNER_RIGHT[corner] ? maxX + padM : minX - padM;
			const y = CORNER_LOW[corner] ? maxY + padM : minY - padM;
			this.positions[corner * XY] = (x - origin.x) / unitM;
			this.positions[corner * XY + 1] = (y - origin.y) / unitM;
			this.ground[corner * XY] = x - anchorX;
			this.ground[corner * XY + 1] = y - anchorY;
		}
		this.mesh.geometry.getBuffer('aPosition').update();
		this.mesh.geometry.getBuffer('aGround').update();

		const [red, green, blue] = rgbOf(spec.color);
		this.color[0] = red;
		this.color[1] = green;
		this.color[2] = blue;
		this.extent[0] = minX - anchorX;
		this.extent[1] = minY - anchorY;
		this.extent[2] = maxX - anchorX;
		this.extent[3] = maxY - anchorY;
		for (const [index, values] of this.levels.entries()) {
			const level = spec.levels[first + index];
			values[0] = level?.spacingM ?? 0;
			values[1] = level?.alpha ?? 0;
		}
		this.uniforms.uniforms.uPixelsPerMeter = pixelsPerMeter;
		this.uniforms.uniforms.uRadiusPx = spec.radiusPx;
		this.uniforms.update();
	}

	destroy(): void {
		// A mesh leaves its shader and its geometry alive when it goes.
		const { geometry } = this.mesh;
		this.mesh.shader?.destroy();
		this.mesh.destroy();
		geometry.destroy(true);
	}
}
