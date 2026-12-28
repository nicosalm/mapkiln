// The surface on the GPU. Each tile is a grid of triangles whose corners are lifted up the
// page by their height, drawn north to south so nearer ground covers farther, and toned per
// pixel by the scene's light: land and the water beside it in one pass. Under the tiles lies
// the open sea, one quad toned by the same depths. The arithmetic mirrors `surfaceTonesAt` in
// @map/scene, which export and tests run on the CPU.
import {
	BANDS,
	type Bounds,
	type ClimateField,
	type CoarseGrid,
	type ColorRole,
	DUNES,
	EDGE,
	FIELDS,
	FOLIAGE,
	GRAIN,
	gullyWeights,
	ICE,
	INKED,
	type InkedLook,
	LIT,
	layerSlope,
	layerWeights,
	MOUTH,
	NOISE,
	noiseLattice,
	REALMS,
	RIVERS,
	type SeaField,
	SNOWED,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
	TEMPERATE,
	type TerrainLook,
	type TileRealms,
	type TileRivers,
	type Tone,
	WORN,
	waterStrokeRate,
} from '@map/scene';
import {
	Buffer,
	BufferImageSource,
	BufferUsage,
	Geometry,
	GlProgram,
	Mesh,
	Shader,
	UniformGroup,
} from 'pixi.js';
import { rgb } from './color';
import { CORNERS, meshIndices, STRIDES, type TileRelief, tileRelief } from './mesh';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
/** Channels per sample in the ground texture: height, distance from the shore, trees, flat cover. */
const GROUND_CHANNELS = 4;
const BYTE_MAX = 255;
/**
 * No ground is drawn through corners nearer than about this on screen: smaller triangles cost
 * time without adding detail, since every pixel an edge crosses is shaded once for each side. Where a cell is narrower than half of it, every second, fourth
 * or eighth corner is the finest drawn.
 */
const FINEST_TRIANGLE_PX = 4;
/**
 * Ground is drawn within this of where every corner would put it on the page, in device
 * pixels: the leave that lets level ground go through few corners (see `mesh.ts`). Ground
 * with more relief than that lifts into is drawn through every corner, as it always was.
 */
const DRAWN_WITHIN_PX = 0.5;
/**
 * Ground folds out of sight where it falls away northward by a cell's width for each cell, as
 * the tilt draws it. A tile whose steepest fall comes within this share of that is taken to
 * fold: the margin covers what its heights lose as half-floats on the GPU.
 */
const FOLDS_FROM = 0.9;
/**
 * A tile keeps its triangles for this many magnifications: the one it is drawn at and the
 * one before, so zooming back and forth across a step builds nothing.
 */
const DETAILS_KEPT = 2;
/**
 * The shore's softening divides by how fast the distance from it changes across a pixel; far
 * from any shore that is zero, and this stands in for it.
 */
const SHORE_PIXEL_FLOOR = 1e-6;
/** Values per texel of the river texture. */
const RGBA = 4;
/**
 * A tile's watercourses as one texture. Its first rows list, for each square of the tile,
 * the stretches near it: a row of the texture per row of squares, `RIVER_LIST_TEXELS` texels
 * per square, four stretches to a texel. Below them lie the stretches, two texels each: their
 * ends, then half their widths and whether a marsh holds their water.
 */
const RIVER_LIST_TEXELS = RIVERS.slots / RGBA;
const RIVER_TEXTURE_WIDTH = RIVERS.buckets * RIVER_LIST_TEXELS;
const RIVER_LIST_ROWS = RIVERS.buckets;
const STRETCH_TEXELS = 2;
/** Farther than any stretch lies from a point of its tile. */
const NO_RIVER_CELLS = 1e6;
/** Values per color. */
const RGB = 3;
/** The shader holds this many realm colors: a realm of a color past them has no band, here or in export. */
const REALM_COLORS = REALMS.mostColors;
/**
 * The uniform each realm color is held in, by its place among the look's. Each has a uniform
 * of its own: an array of them is sent again with every draw, where a single value is sent
 * when it changes, and that cost every world's frame up to two milliseconds at high
 * magnification, realms or none.
 */
const REALM_COLOR_UNIFORMS = Array.from(
	{ length: REALM_COLORS },
	(_, index) => `uRealmColor${index}`,
);
/** A color's number is a whole one read from a texture: halfway to the next tells it from the next. */
const ROUNDS_UP_FROM = 0.5;
/** Deeper inside a realm than any point lies: where the search for a point's holder starts. */
const NOWHERE_INSIDE = -1e9;

/** A number as a GLSL float literal. */
function float(value: number): string {
	return Number.isInteger(value) ? `${value}.0` : String(value);
}

/** Another random value from the same hash, read from its finer digits. */
function digits(own: string, finer: number): string {
	return `fract(${own} * ${float(finer)})`;
}

/** The shares of fields in leaf and in grain as a GLSL vector. */
function shares({ leaf, grain }: { leaf: number; grain: number }): string {
	return `vec2(${float(leaf)}, ${float(grain)})`;
}

const VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform sampler2D uGround;
uniform float uLiftCells;
out vec2 vSample;

void main() {
	ivec2 sampleIndex = ivec2(aPosition) + ${SURFACE_MARGIN};
	float height = texelFetch(uGround, sampleIndex, 0).r;
	vec2 corner = aPosition + 0.5;
	corner.y -= height * uLiftCells;
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(corner, 1.0)).xy, 0.0, 1.0);
	vSample = vec2(sampleIndex) + 0.5;
}`;

/** A layer of the surface's texture: the lattice at `point`, this many times finer, from -1 to 1. */
function layerRead(point: string, layer: number): string {
	const scale = NOISE.finer ** layer;
	const apart = layer * NOISE.layerApart;
	return `(2.0 * latticeAt(${point} * ${float(scale)} + ${float(apart)}) - 1.0)`;
}

/**
 * Layered noise at `point`, each layer weighed by a component of `weights`: a layer of no
 * weight is not read. The weights are the same for every pixel of a frame, so the branches
 * are too.
 */
function layersRead(point: string, weights: string, layers: number): string {
	return ['x', 'y', 'z', 'w']
		.slice(0, layers)
		.map(
			(part, layer) =>
				`(${weights}.${part} > 0.0 ? ${weights}.${part} * ${layerRead(point, layer)} : 0.0)`,
		)
		.join(' + ');
}

/**
 * What the tiles' shader and the open sea's share: the surface's texture, read from the
 * lattice in layers, and the water's tone by depth. It follows `noise.ts` and `depthTone` in
 * @map/scene line for line, with their constants.
 */
const TEXTURE = `
uniform sampler2D uNoise;
uniform sampler2D uSea;
uniform vec4 uSeaFrame;
uniform vec3 uWaterShallow;
uniform vec3 uWaterCold;
uniform vec3 uWaterHot;
uniform vec3 uWaterDeep;
uniform vec4 uGroundAt;
uniform float uDeepAtM;
uniform float uBands;
uniform float uWanderCells;
uniform vec2 uWanderLayers;
uniform float uWanderRate;
uniform float uGrainCells;
uniform vec3 uGrainLayers;
uniform sampler2D uClimate;
uniform vec4 uClimateFrame;
uniform float uColdest;
uniform vec4 uIce;
uniform float uIceBelow;
uniform vec2 uPatchLayers;
uniform vec3 uLight;
uniform vec4 uShadow;
uniform vec4 uHighlight;
uniform vec4 uCoast;
uniform float uCoastWidthCells;
uniform float uCoastLitShare;
// How far a bank's line reaches on a marsh's own water, and on a river's.
uniform vec2 uCoastOwnShare;

float smooth01(float value) {
	float t = clamp(value, 0.0, 1.0);
	return t * t * (3.0 - 2.0 * t);
}

// A coarse field over the whole map (the sea floor, the land's wetness) at a point given in
// the ground's cells.
float coarse(sampler2D field, vec4 frame, vec2 cell) {
	vec2 at = cell / frame.zw - frame.xy;
	return textureLod(field, at / vec2(textureSize(field, 0)), 0.0).r;
}

// The lattice between its points: the texture's own filtering does the blend, by a weight
// that is level at each point.
float latticeAt(vec2 point) {
	vec2 whole = floor(point);
	vec2 part = point - whole;
	vec2 eased = part * part * (3.0 - 2.0 * part);
	return textureLod(uNoise, (whole + eased + 0.5) / ${float(NOISE.period)}, 0.0).r;
}

// The inked surface (PLAN D129), \`strokeAt\`, \`hatchAt\` and their kin in @map/scene line for line.
uniform vec4 uInkedLines;
uniform vec4 uLightSteps;
uniform vec4 uLightTones;
uniform float uLitSoftness;
uniform vec4 uOutline;
uniform vec2 uForestLine;
uniform vec2 uCrown;
uniform vec2 uRealmFlat;
uniform vec4 uHatch;
uniform vec4 uHatchAcross;
uniform vec4 uHatchWeight;
uniform float uHatchSwing;
uniform vec4 uStroke;
uniform vec4 uTurnedStroke;
uniform vec4 uStrokeAlong;
uniform vec4 uWaterStroke;
uniform vec2 uWaterAlong;
uniform vec4 uPaint;
uniform vec4 uPaint2;
uniform float uWaterStrokeRate;
uniform vec3 uPaintWarm;
uniform vec3 uPaintCool;
uniform vec3 uStrokeWeights;
uniform vec3 uStrokeSwayWeights;
uniform vec3 uTurnedWeights;
uniform vec3 uTurnedSwayWeights;
uniform vec3 uWaterWeights;
uniform vec3 uWaterSwayWeights;
uniform vec3 uTurnWeights;
uniform vec3 uPatchWeights;
uniform vec3 uHatchSwayWeights;
// How far a pixel spans, in the ground's cells: set at the start of each pixel, since a bank's
// line is drawn over one pixel wherever it is asked for.
float pixelSpan = 1.0;

// Layered noise as \`layeredNoise\` reads it, by weights the renderer works out once a frame
// (\`layerWeights\`): a layer of no weight is not read.
float inkedNoise(vec2 point, vec3 weights) {
	float total = 0.0;
	float scale = 1.0;
	for (int layer = 0; layer < 3; layer++) {
		if (weights[layer] > 0.0) {
			total += weights[layer] * (2.0 * latticeAt(point * scale + float(layer) * ${float(NOISE.layerApart)}) - 1.0);
		}
		scale *= ${float(NOISE.finer)};
	}
	return total;
}

// Brush strokes: dims are a stroke's length, width and sway, in cells; along its way; the
// weights of its layers and of its sway's.
float strokeAt(vec2 cell, vec3 dims, vec2 along, vec3 weights, vec3 swayWeights, float apart) {
	// Strokes finer than the pixels have no layer to show, and their sway is not read either.
	if (weights.x <= 0.0) return 0.0;
	float u = dot(cell, along);
	float v = dot(cell, vec2(-along.y, along.x));
	float swing = dims.x * ${float(INKED.swayOfLength)};
	float swayed = v + dims.z * dims.y * inkedNoise(vec2(u / swing + apart, v / swing), swayWeights);
	return inkedNoise(vec2(u / dims.x + apart, swayed / dims.y + apart), weights);
}

// The land's strokes: only the way the patches choose is read where they choose one alone.
float landStrokeAt(vec2 cell) {
	if (uStrokeWeights.x <= 0.0 && uTurnedWeights.x <= 0.0) return 0.0;
	float which = smooth01(0.5 + uTurnedStroke.w * inkedNoise(cell / uPaint2.w + ${float(INKED.turnAt)}, uTurnWeights));
	// Branches, not a choice of two values, which a compiler may read both sides of.
	float first = 0.0;
	float turned = 0.0;
	if (which < 1.0) first = strokeAt(cell, uStroke.xyz, uStrokeAlong.xy, uStrokeWeights, uStrokeSwayWeights, ${float(INKED.strokeAt)});
	if (which > 0.0) turned = strokeAt(cell, uTurnedStroke.xyz, uStrokeAlong.zw, uTurnedWeights, uTurnedSwayWeights, ${float(INKED.turnedAt)});
	if (which <= 0.0) return first;
	if (which >= 1.0) return turned;
	return mix(first, turned, which);
}

float waterStrokeAt(vec2 cell, float apart) {
	return strokeAt(cell, uWaterStroke.xyz, uWaterAlong, uWaterWeights, uWaterSwayWeights, apart);
}

// Hatch lines across \`across\` on the page, this share of their spacing thick: drawn as lines
// while they stand far enough apart, and as the tone they average closer.
float hatchAt(vec2 page, vec2 across, float weight, float apart, float pixel) {
	float spacing = uHatch.w;
	float u0 = dot(page, across);
	float v0 = dot(page, vec2(-across.y, across.x));
	float drawn = clamp((spacing / pixel - ${float(INKED.hatchFromPx)}) / ${float(INKED.hatchRangePx)}, 0.0, 1.0);
	float halfWidth = spacing * 0.5 * clamp(weight, 0.0, 1.0);
	// Lines too close to be drawn are their even tone, wherever they would sway.
	if (drawn <= 0.0) return 2.0 * halfWidth / spacing;
	float swing = spacing * uHatchSwing;
	float u = u0 + uHatchWeight.w * spacing * inkedNoise(vec2(v0 / swing + apart, u0 / (spacing * ${float(INKED.hatchSwayAlongSpacings)}) + apart), uHatchSwayWeights);
	float fromLine = abs(u / spacing - floor(u / spacing + 0.5)) * spacing;
	float lined = clamp((halfWidth - fromLine) / pixel + 0.5, 0.0, 1.0);
	return lined * drawn + (2.0 * halfWidth / spacing) * (1.0 - drawn);
}

float inSteps(float value) {
	return uLightTones.x
		+ (uLightTones.y - uLightTones.x) * smooth01((value - uLightSteps.x) / uLightSteps.w + 0.5)
		+ (uLightTones.z - uLightTones.y) * smooth01((value - uLightSteps.y) / uLightSteps.w + 0.5);
}

// How many bands deep the sea floor puts the water at a point, with no wander.
float bandsDeep(vec2 cell) {
	return coarse(uSea, uSeaFrame, cell) / uDeepAtM * uBands;
}

// How deep the water is shown at a point given in the ground's cells, 0 to 1: in bands, each a
// level tone, the step to the next drawn over about one pixel.
float depthTone(vec2 cell, float pixelCells) {
	if (uBands <= 0.0) return smooth01(coarse(uSea, uSeaFrame, cell) / uDeepAtM);
	float deep = bandsDeep(cell);
	if (!(deep < uBands + ${float(BANDS.wanderWithin)})) return 1.0;
	vec2 wanderPoint = cell / uWanderCells + ${float(NOISE.waterAt)};
	float here = deep + ${layersRead('wanderPoint', 'uWanderLayers', NOISE.patchLayers)};
	if (INKED) here += uPaint2.y * waterStrokeAt(cell, ${float(INKED.waterBandsAt)});
	if (here >= uBands + 1.0) return 1.0;
	float across = abs(bandsDeep(cell + vec2(pixelCells, 0.0)) - deep)
		+ abs(bandsDeep(cell + vec2(0.0, pixelCells)) - deep)
		+ uWanderRate + uWaterStrokeRate;
	float level = floor(here);
	float rise = across > 0.0 ? clamp((here - level - 1.0) / across + 1.0, 0.0, 1.0) : 0.0;
	return clamp((level + rise) / uBands, 0.0, 1.0);
}

// Warmth by the sea at a point given in the ground's cells.
float warmthBySea(vec2 cell) {
	vec2 at = cell / uClimateFrame.zw - uClimateFrame.xy;
	return textureLod(uClimate, at / vec2(textureSize(uClimate, 0)), 0.0).g;
}

// How cold a climate this warmth makes (x) and how hot (y), each 0 to 1: \`climateFor\` in @map/scene.
vec2 climateOf(float warmth) {
	return vec2(
		1.0 - smooth01((warmth - uGroundAt.x) / (uGroundAt.y - uGroundAt.x)),
		smooth01((warmth - uGroundAt.z) / (uGroundAt.w - uGroundAt.z))
	);
}

// The water's color where it is shown this deep. Its shallows are the climate's, and the deep is
// one color everywhere, so only a pixel short of the deep reads the climate.
vec3 waterTone(vec2 cell, float depth) {
	if (depth >= 1.0) return uWaterDeep;
	vec2 climate = climateOf(warmthBySea(cell));
	return mix(mix(mix(uWaterShallow, uWaterCold, climate.x), uWaterHot, climate.y), uWaterDeep, depth);
}

// The dark line a bank lays on its water, this many cells out from it, where the line reaches
// so many cells at its fullest. shaded is 1 where the land (or the ice) stands between the
// water and the light, -1 where the bank faces it.
float bankLine(float reach, float offshore, float shaded) {
	float share = uCoastLitShare + (1.0 - uCoastLitShare) * smooth01(0.5 + 0.5 * shaded);
	if (INKED) return clamp((reach * share - offshore) / pixelSpan + 0.5, 0.0, 1.0);
	return share * (1.0 - smooth01(offshore / (reach * share)));
}

// How far the wander of the ice's margin moves it at a point, in warmth.
float iceWander(vec2 cell) {
	vec2 icePoint = cell / uWanderCells + ${float(NOISE.iceAt)};
	return ${float(ICE.wander)} * (${layersRead('icePoint', 'uPatchLayers', NOISE.patchLayers)});
}

// Above zero where ice lies: how much colder it is than ice needs, with the wander counted in.
float iceField(vec2 cell) {
	return uIceBelow - warmthBySea(cell) + iceWander(cell);
}

// The ice at a point of water. x: how much lies there; y: the dark line its edge lays on the
// water beside it; z: the rim along its edge, above zero in shade and below zero lit. The
// climate is read only on a map cold enough somewhere to have any ice, which is the same for
// every pixel of a frame.
vec3 frozen(vec2 cell, float pixelCells) {
	float belt = ${float(ICE.wander * ICE.reach)};
	if (uIce.a <= 0.0 || uColdest > uIceBelow + belt) return vec3(0.0);
	float colder = uIceBelow - warmthBySea(cell);
	if (colder < -belt) return vec3(0.0);
	float wander = iceWander(cell);
	float thickness = 1.0 - ${float(ICE.thin)} * clamp(0.5 - 0.5 * wander / ${float(ICE.wander)}, 0.0, 1.0);
	if (colder > belt) return vec3(thickness, 0.0, 0.0);
	// In the belt, ice lies where it is cold enough with the wander counted in. Its edge is one
	// pixel wide, and the way the ice lies from here is the way that grows fastest.
	float here = colder + wander;
	vec2 toIce = vec2(
		iceField(cell + vec2(pixelCells, 0.0)) - here,
		iceField(cell + vec2(0.0, pixelCells)) - here
	);
	float across = abs(toIce.x) + abs(toIce.y);
	if (across <= 0.0) return here > 0.0 ? vec3(thickness, 0.0, 0.0) : vec3(0.0);
	float cover = clamp(here / across + 0.5, 0.0, 1.0);
	float inside = here / across * pixelCells;
	float span = length(toIce) * length(uLight.xy);
	float shaded = span > 0.0 ? dot(toIce, uLight.xy) / span : 0.0;
	return vec3(
		cover * thickness,
		inside < 0.0 ? ${float(ICE.line)} * bankLine(uCoastWidthCells, -inside, shaded) : 0.0,
		inside > 0.0
			? (1.0 - smooth01(inside / (${float(ICE.rimOfLine)} * uCoastWidthCells))) * ${float(ICE.rim)} * shaded
			: 0.0
	);
}

// Water under its ice, with the dark line of a bank or of the ice's edge over both. The ice's
// rim takes the light's tones.
vec3 withIce(vec3 water, vec3 ice, float line) {
	vec3 sheet = mix(uIce.rgb, ice.z > 0.0 ? uShadow.rgb : uHighlight.rgb, abs(ice.z));
	vec3 color = mix(water, sheet, uIce.a * ice.x);
	return mix(color, uCoast.rgb, uCoast.a * max(line, ice.y));
}

// The print's grain at a point: what every tone there is multiplied by.
float speckAt(vec2 cell) {
	vec2 grainPoint = cell / uGrainCells + ${float(NOISE.grainAt)};
	return 1.0 + ${layersRead('grainPoint', 'uGrainLayers', NOISE.grainLayers)};
}
`;

// The canopy's grain follows `surfaceTonesAt` in @map/scene line for line, with its constants.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vSample;
uniform sampler2D uGround;
uniform vec2 uTileCell;
uniform float uSlope;
uniform float uTintFullM;
uniform vec3 uTintCold;
uniform vec3 uTintHot;
// How steep ground is that falls away as steeply as rock needs, and how much of it is rock there.
uniform vec2 uTintSteep;
uniform float uMoundCells;
uniform float uCanopyRelief;
// The leaves of a crown: how far its outline strays, how steep its clumps are, how far crowns differ
// in tone and how much light they give back; then the weights of the layers of its bends and clumps.
uniform vec4 uFoliage;
uniform vec4 uFoliageLayers;
uniform vec2 uSnowLayers;
// Worn ground: how steep gullies are and how far apart in cells, how steep bumps are and how far
// across; the weight of each size of gully; and those of the layers of bumps, then of patches.
uniform vec4 uWorn;
uniform vec3 uGullyWeights;
uniform vec3 uWornLayers;
uniform vec3 uPaper;
uniform vec4 uWet;
uniform vec4 uTint;
uniform vec4 uFlat;
uniform vec4 uCanopy;
uniform vec3 uCanopyDry;
uniform vec3 uCanopyCold;
uniform vec3 uCanopyHot;
uniform vec3 uFlatDry;
uniform vec3 uFlatCold;
uniform vec3 uFlatHot;
// The sizes of a district and the largest field, the width of a line and the distance between rows, in cells.
uniform vec4 uFields;
// The strength of the fields' colors, how much of the ground's color they take on in the cold and in the heat, and the strength of rows.
uniform vec4 uFieldsTone;
uniform vec3 uFieldLeaf;
uniform vec3 uFieldGrain;
uniform vec3 uFieldPlowed;
uniform vec3 uFieldLine;
uniform vec4 uDunes;
uniform vec3 uDunesCold;
uniform vec3 uDunesHot;
uniform vec4 uDunesShape;
uniform vec2 uSnowShed;
uniform float uSnowOnTrees;
uniform vec4 uEdge;
uniform float uHardness;
uniform float uLiftCells;
uniform float uEdgeWidthCells;
uniform float uCoolingPerM;
uniform vec3 uColdDry;
uniform vec3 uColdWet;
uniform vec3 uHotDry;
uniform vec3 uHotWet;
uniform vec4 uSnow;
uniform vec2 uSnowAt;
uniform sampler2D uRivers;
uniform float uHasRivers;
uniform float uFolds;
uniform sampler2D uRealms;
uniform float uHasRealms;
uniform vec4 uRealmBand;
uniform vec4 uRealmLine;
uniform float uRealmLineCells;
uniform float uRealmCount;
${REALM_COLOR_UNIFORMS.map((name) => `uniform vec3 ${name};`).join('\n')}
out vec4 finalColor;
${TEXTURE}
float unit(ivec2 cell, uint salt) {
	uint h = (uint(cell.x) * ${GRAIN.hashX}u) ^ (uint(cell.y) * ${GRAIN.hashY}u) ^ salt;
	h ^= h >> 16;
	h *= ${GRAIN.mixA}u;
	h ^= h >> 15;
	h *= ${GRAIN.mixB}u;
	h ^= h >> 16;
	return float(h >> ${32 - GRAIN.unitBits}) / ${float(2 ** GRAIN.unitBits)};
}

// The climate of ground this high at a cell: its warmth, how cold and how hot a climate that is,
// and how wet the land is.
vec4 climateAt(vec2 cell, float height) {
	vec2 at = cell / uClimateFrame.zw - uClimateFrame.xy;
	vec2 climate = textureLod(uClimate, at / vec2(textureSize(uClimate, 0)), 0.0).rg;
	float warmth = climate.g - uCoolingPerM * height;
	return vec4(warmth, climateOf(warmth), climate.r);
}

// How much wetter than the ground a tree reads, or drier, and how much of the snow it holds: the
// \`stray\` of \`treeClimate\`, and \`treeSnow\`, in @map/scene.
float treeStray(float height) {
	return ${float(GRAIN.stray)} * (fract(height * ${float(GRAIN.strayDigits)}) - 0.5);
}
float treeSnow(float height) {
	return 1.0 + ${float(GRAIN.snowStray)} * (2.0 * fract(height * ${float(GRAIN.kindDigits)}) - 1.0);
}

// The climate a mound's own tree takes its shape and color by, as \`treeClimate\` in @map/scene:
// how cold, how hot and how wet.
vec3 treeClimate(float height, vec3 climate) {
	float kind = fract(height * ${float(GRAIN.kindDigits)});
	return vec3(
		clamp((climate.xy * ${float(1 + GRAIN.kindEase)} - kind) / ${float(GRAIN.kindEase)}, 0.0, 1.0),
		clamp(climate.z + treeStray(height), 0.0, 1.0)
	);
}

// The shares of fields in leaf and in grain, as \`cropShares\` in @map/scene.
vec2 cropShares(vec4 climate) {
	vec2 cool = mix(${shares(FIELDS.mild)}, ${shares(FIELDS.cold)}, climate.y);
	vec2 warm = mix(${shares(FIELDS.hotDry)}, ${shares(FIELDS.hotWet)}, climate.w);
	return mix(cool, warm, climate.z);
}

// The farmland at a point: \`FieldTones\` in @map/scene. \`crops\` is how far it is in leaf, in grain and plowed.
struct Farmed {
	vec3 crops;
	float tone;
	float line;
	vec2 rowSlope;
};

// The farmland at a point: \`fieldTonesAt\` in @map/scene.
Farmed farmedAt(vec2 cell, float density, vec4 climate, float pixelCells, vec2 texel) {
	Farmed farmed = Farmed(vec3(0.0), 0.0, 0.0, vec2(0.0));
	float districtWide = uFields.x;
	float largest = uFields.y;
	float lineWide = uFields.z;
	float rowWide = uFields.w;
	float thin = smooth01(density / ${float(FIELDS.thin)});
	float detail = clamp((${float(FIELDS.fadeFromPixelsPerField)} - pixelCells / largest) / ${float(FIELDS.fadeRange)}, 0.0, 1.0);
	vec3 around = vec3(cropShares(climate), 0.0);
	around.z = 1.0 - around.x - around.y;
	farmed.crops = density * thin * (1.0 - detail) * around;
	if (detail <= 0.0) return farmed;

	// Find the district: \`districtAt\` in @map/scene.
	vec2 bends = cell / (${float(FIELDS.bend)} * largest);
	vec2 strays = 2.0 * vec2(latticeAt(bends + ${float(FIELDS.bendAt.x)}), latticeAt(bends + ${float(FIELDS.bendAt.y)})) - 1.0;
	vec2 p = (cell + ${float(FIELDS.stray)} * largest * strays) / districtWide;
	ivec2 square = ivec2(floor(p));
	ivec2 district = square;
	vec2 at = vec2(0.0);
	vec2 next = vec2(0.0);
	float least = 1.0e9;
	float second = 1.0e9;
	for (int dj = -1; dj <= 1; dj++) {
		for (int di = -1; di <= 1; di++) {
			ivec2 c = square + ivec2(di, dj);
			float own = unit(c, ${FIELDS.saltMiddle}u);
			vec2 middle = vec2(c) + 0.5 + ${float(FIELDS.jitter)} * (vec2(own, ${digits('own', FIELDS.halfDigits)}) - 0.5);
			vec2 from = p - middle;
			float away = dot(from, from);
			if (away < least) {
				second = least;
				next = at;
				least = away;
				at = middle;
				district = c;
			} else if (away < second) {
				second = away;
				next = middle;
			}
		}
	}
	float districtOwn = unit(district, ${FIELDS.saltDistrict}u);
	vec2 along = normalize(vec2(1.0, 2.0 * districtOwn - 1.0));
	vec2 across = vec2(-along.y, along.x);
	vec2 fromMiddle = (p - at) * districtWide;
	vec2 here = vec2(dot(fromMiddle, along), dot(fromMiddle, across));
	vec2 toNext = next - at;
	float apartBy = length(toNext);
	float border = (second - least) / (2.0 * apartBy) * districtWide;
	vec2 outward = vec2(dot(toNext, along), dot(toNext, across)) / apartBy;

	// Find the field: \`fieldAt\` in @map/scene. \`from\` and \`to\` are its corners in the district.
	vec2 from = vec2(-${float(FIELDS.reach)} * districtWide);
	vec2 to = -from;
	int part = 1;
	for (int cut = 0; cut < ${FIELDS.mostCuts}; cut++) {
		vec2 size = to - from;
		float own = unit(ivec2(district.x * ${FIELDS.perDistrict} + part, district.y), ${FIELDS.saltCut}u);
		bool isAcross = size.x > size.y * ${float(FIELDS.longer)};
		if (dot(size, size) <= largest * largest) {
			float side = isAcross ? size.x / ${float(FIELDS.longer)} : size.y;
			if (side < ${float(FIELDS.shortest)} * largest || ${digits('own', FIELDS.secondDigits)} < ${float(FIELDS.whole)}) break;
		}
		float share = 0.5 + ${float(FIELDS.uneven)} * (own - 0.5);
		part *= 2;
		if (isAcross) {
			float cutAt = from.x + size.x * share;
			if (here.x < cutAt) {
				to.x = cutAt;
			} else {
				from.x = cutAt;
				part += 1;
			}
		} else {
			float cutAt = from.y + size.y * share;
			if (here.y < cutAt) {
				to.y = cutAt;
			} else {
				from.y = cutAt;
				part += 1;
			}
		}
	}
	vec2 middle = (from + to) * 0.5;
	middle = at * districtWide + along * middle.x + across * middle.y;
	vec4 there = texture(uGround, (middle - uTileCell + ${float(SURFACE_MARGIN)}) * texel);
	if (-there.b < ${float(FIELDS.worked)}) return farmed;
	float near = thin * detail;
	float own = unit(ivec2(district.x * ${FIELDS.perDistrict} + part, district.y), ${FIELDS.saltField}u);

	vec2 offFrom = here - from;
	vec2 offTo = to - here;
	float edge = min(border, min(min(offFrom.x, offFrom.y), min(offTo.x, offTo.y)));
	farmed.line = near * clamp((lineWide * 0.5 - edge) / pixelCells + 0.5, 0.0, 1.0) * min(1.0, lineWide / (pixelCells * ${float(FIELDS.lineFullPx)}));

	// The crop is a place on the range from leaf to grain to plowed, and a blend near the two borders.
	float crop = fract(${digits('districtOwn', FIELDS.secondDigits)} + ${float(FIELDS.variety)} * own);
	vec2 grown = cropShares(climateAt(middle, there.r));
	float pastLeaf = smooth01((crop - grown.x) / ${float(2 * FIELDS.ripening)} + 0.5);
	float plowed = smooth01((crop - grown.x - grown.y) / ${float(2 * FIELDS.ripening)} + 0.5);
	vec3 kinds = vec3(1.0 - pastLeaf, pastLeaf - plowed, plowed);
	// The width of the field here, measured at a right angle to the district's border.
	vec2 far = vec2(outward.x < 0.0 ? offTo.x : offFrom.x, outward.y < 0.0 ? offTo.y : offFrom.y) / max(abs(outward), ${float(FIELDS.leastRate)});
	float plowable = near * clamp((border + min(far.x, far.y) - ${float(FIELDS.verge)} * largest) / pixelCells + 0.5, 0.0, 1.0);
	// Soften the edge between two fields over one pixel.
	farmed.crops += plowable * mix(around, kinds, clamp(edge / pixelCells + 0.5, 0.0, 1.0));
	farmed.tone = plowable * ${float(FIELDS.toneSpread)} * (2.0 * ${digits('own', FIELDS.secondDigits)} - 1.0);
	float drawn = clamp((rowWide / pixelCells - ${float(FIELDS.rowsFromPx)}) / ${float(FIELDS.rowsRangePx)}, 0.0, 1.0);
	if (drawn > 0.0) {
		bool isLong = to.x - from.x >= to.y - from.y;
		bool runsAlong = isLong != (${digits('own', FIELDS.thirdDigits)} < ${float(FIELDS.turned)});
		float way = fract((runsAlong ? offFrom.y : offFrom.x) / rowWide);
		float side = way < 0.5 ? 16.0 * way * (0.5 - way) : -16.0 * (way - 0.5) * (1.0 - way);
		float slope = dot(kinds, vec3(${float(FIELDS.rowsIn.leaf)}, ${float(FIELDS.rowsIn.grain)}, ${float(FIELDS.rowsIn.plowed)}))
			* side * drawn * plowable * smooth01(edge / (${float(FIELDS.headland)} * rowWide));
		farmed.rowSlope = slope * (runsAlong ? across : along);
	}
	return farmed;
}

// How the sides of gullies slope across the fall, as \`gullySideAt\` in @map/scene reads it.
float gullySide(vec2 point, vec2 fall) {
	vec2 whole = floor(point);
	ivec2 corner = ivec2(whole);
	vec2 part = point - whole;
	vec2 eased = part * part * (3.0 - 2.0 * part);
	float side = 0.0;
	for (int dj = 0; dj <= 1; dj++) {
		for (int di = 0; di <= 1; di++) {
			vec2 off = part - vec2(di, dj);
			float way = fract((off.y * fall.x - off.x * fall.y) * ${float(WORN.perCell)} + unit(corner + ivec2(di, dj), ${WORN.saltGully}u));
			float slope = way < 0.5 ? 16.0 * way * (0.5 - way) : -16.0 * (way - 0.5) * (1.0 - way);
			vec2 weight = mix(1.0 - eased, eased, vec2(di, dj));
			side += weight.x * weight.y * slope;
		}
	}
	return side;
}

// What weather adds to a slope, as \`wornAt\` in @map/scene.
vec2 wornBy(vec2 cell, vec2 slope) {
	float steep = length(slope);
	if (steep <= 0.0) return vec2(0.0);
	vec2 added = vec2(0.0);
	float bumps = uWorn.z * smooth01(steep / ${float(WORN.bumpsFull)});
	if (bumps > 0.0) {
		vec2 eastAt = cell / uWorn.w + ${float(WORN.bumpAt.x)};
		vec2 southAt = cell / uWorn.w + ${float(WORN.bumpAt.y)};
		added = bumps * vec2(${layersRead('eastAt', 'uWornLayers', WORN.layers)}, ${layersRead('southAt', 'uWornLayers', WORN.layers)});
	}
	float cut = uWorn.x * smooth01((steep - ${float(WORN.gulliesFrom)}) / ${float(WORN.gulliesFull - WORN.gulliesFrom)});
	if (cut <= 0.0) return added;
	vec2 fall = slope / steep;
	float side = 0.0;
${WORN.gullySizes
	.map(
		(size, index) =>
			`	if (uGullyWeights[${index}] > 0.0) side += uGullyWeights[${index}] * gullySide(cell / (uWorn.y * ${float(size)}), fall);`,
	)
	.join('\n')}
	float patches = uWornLayers.z * (2.0 * latticeAt(cell / (uWorn.y * ${float(WORN.patchOfSize)}) + ${float(WORN.patchAt)}) - 1.0);
	return added + cut * side * (1.0 + ${float(WORN.patchSpread)} * patches) * vec2(-fall.y, fall.x);
}

// How much of a tree's snow lies at a point of its crown, as \`snowOnTreeAt\` in @map/scene: \`from\` is
// the way there from the tree's middle, in grain cells.
float snowOnTree(ivec2 tree, vec2 from, float radius, float inside, float clump) {
	float outward = length(from);
	float toLight = length(uLight.xy);
	float facing = toLight > 0.0 ? dot(from, uLight.xy) / (toLight * radius) : 0.0;
	float branch = 0.0;
	if (outward > 0.0) {
		vec2 at = from / outward * ${float(SNOWED.branchCircle)} + vec2(tree) * vec2(${float(SNOWED.branchApart.x)}, ${float(SNOWED.branchApart.y)}) + ${float(SNOWED.branchAt)};
		branch = (2.0 * latticeAt(at) - 1.0) * min(1.0, outward / (radius * ${float(SNOWED.branchFrom)}));
	}
	float place = ${float(SNOWED.top)} * (inside - ${float(SNOWED.middle)}) + ${float(SNOWED.toLight)} * facing
		+ ${float(SNOWED.clumps)} * clump + ${float(SNOWED.branches)} * branch;
	float uneven = INKED ? ${float(SNOWED.unevenInked)} : ${float(SNOWED.uneven)};
	float softness = INKED ? ${float(SNOWED.softnessInked)} : ${float(SNOWED.softness)};
	return 1.0 - uneven + uneven * ${float(SNOWED.most)} * smooth01(0.5 + place / softness);
}

// How steeply a dune climbs, as \`duneSlopeAt\` in @map/scene.
float duneSlope(vec2 cell, float pixelCells) {
	float detail = clamp((${float(DUNES.fadeFromPixelsPerDune)} - pixelCells / uDunesShape.x) / ${float(DUNES.fadeRange)}, 0.0, 1.0);
	if (detail <= 0.0) return 0.0;
	vec2 q = cell / uDunesShape.x;
	vec2 bends = q / ${float(DUNES.bendLength)};
	float bent = ${float(DUNES.bend)} * (
		(2.0 * latticeAt(bends + ${float(DUNES.bendAt)}) - 1.0)
		+ ${float(DUNES.finerShare)} * (2.0 * latticeAt(bends * ${float(DUNES.finer)} + ${float(DUNES.finerAt)}) - 1.0)
	);
	float way = fract(dot(q, uDunesShape.zw) + bent);
	float windward = ${float(DUNES.windward)};
	bool rising = way < windward;
	float part = rising ? way / windward : (way - windward) / (1.0 - windward);
	float slope = ${float(DUNES.climb)} * part * (1.0 - part) / (rising ? windward : windward - 1.0);
	float patches = latticeAt(q / ${float(DUNES.patchLength)} + ${float(DUNES.patchAt)});
	return slope * smooth01((patches - ${float(DUNES.goneBelow)}) / ${float(DUNES.fullOver)}) * detail;
}

// How far inside the union of two shapes a point lies (x): the larger of its distances inside
// each, rounded where they are within round of each other. And how much of that is the first
// shape's doing (y).
vec2 joined(float a, float b, float round) {
	float near = round > 0.0 ? max(0.0, 1.0 - abs(a - b) / round) : 0.0;
	return vec2(max(a, b) + near * near * round / 4.0, a >= b ? 1.0 - 0.5 * near : 0.5 * near);
}

// The water's color where it is shown this deep (0 to 1), this many cells out from its bank
// and (in a watercourse) from the bank across it. toLand points to the nearer bank's land:
// that way lies whatever casts a shadow. own is how far the water is a marsh's own and a river's,
// each 0 to 1.
vec3 waterColor(float depth, vec2 cell, float pixelCells, float offshore, float across, vec2 toLand, vec2 own) {
	vec3 color = waterTone(cell, depth);
	vec3 ice = frozen(cell, pixelCells);
	if (min(offshore, across) >= uCoastWidthCells) return withIce(color, ice, 0.0);
	float span = length(toLand) * length(uLight.xy);
	float shaded = span > 0.0 ? dot(toLand, uLight.xy) / span : 0.0;
	float reach = uCoastWidthCells * (1.0 - dot(1.0 - uCoastOwnShare, own));
	return withIce(color, ice, max(bankLine(reach, offshore, shaded), bankLine(reach, across, -shaded)));
}

// A realm's color by its number among the look's, counted from 1.
vec3 realmColor(float number) {
	return ${REALM_COLOR_UNIFORMS.reduceRight(
		(otherwise, name, index) =>
			otherwise ? `number < ${float(index + 1 + ROUNDS_UP_FROM)} ? ${name} : ${otherwise}` : name,
		'',
	)};
}

// Whose land a point is, by the four samples round it: \`realmBetween\` in @map/scene, line for
// line. Each sample holds how far the nearest edge of any territory lies (r), who holds it
// (g), how much farther the nearest edge that runs overland lies (b) and its holder's color (a).
// x: the color of the realm the point is; y: how far inside that realm's edge it lies; z: how far
// off the nearest edge that runs overland lies.
vec3 realmAt(vec2 at) {
	vec2 between = at - 0.5;
	ivec2 first = ivec2(floor(between));
	vec2 part = between - vec2(first);
	vec4 northWest = texelFetch(uRealms, first, 0);
	vec4 northEast = texelFetch(uRealms, first + ivec2(1, 0), 0);
	vec4 southWest = texelFetch(uRealms, first + ivec2(0, 1), 0);
	vec4 southEast = texelFetch(uRealms, first + ivec2(1, 1), 0);
	vec4 weights = vec4(
		(1.0 - part.x) * (1.0 - part.y),
		part.x * (1.0 - part.y),
		(1.0 - part.x) * part.y,
		part.x * part.y
	);
	vec4 edges = vec4(northWest.r, northEast.r, southWest.r, southEast.r);
	vec4 holders = vec4(northWest.g, northEast.g, southWest.g, southEast.g);
	vec4 toBorder = vec4(northWest.b, northEast.b, southWest.b, southEast.b);
	vec4 colors = vec4(northWest.a, northEast.a, southWest.a, southEast.a);
	float inside = ${float(NOWHERE_INSIDE)};
	float color = 0.0;
	for (int c = 0; c < 4; c++) {
		// A sample of another holder counts as that far outside this one's ground.
		vec4 sides = vec4(equal(holders, vec4(holders[c]))) * 2.0 - 1.0;
		float depth = dot(weights, edges * sides);
		if (depth > inside) {
			inside = depth;
			color = colors[c];
		}
	}
	return vec3(color, inside, max(inside, 0.0) + dot(weights, toBorder));
}

void main() {
	vec2 texel = 1.0 / vec2(textureSize(uGround, 0));
	vec2 uv = vSample * texel;
	vec4 ground = texture(uGround, uv);
	vec2 toEast = texture(uGround, uv + vec2(texel.x, 0.0)).rg;
	vec2 toWest = texture(uGround, uv - vec2(texel.x, 0.0)).rg;
	vec2 toSouth = texture(uGround, uv + vec2(0.0, texel.y)).rg;
	vec2 toNorth = texture(uGround, uv - vec2(0.0, texel.y)).rg;
	vec2 eastward = toEast - toWest;
	vec2 southward = toSouth - toNorth;
	// Screen-space rates are taken here, before anything branches: past a branch they are undefined.
	vec2 place = vSample - ${float(SURFACE_MARGIN)};
	vec2 grain = (uTileCell + place) / uMoundCells;
	float grainPixels = max(fwidth(grain.x), fwidth(grain.y));
	float pixelCells = fwidth(place.x);
	pixelSpan = pixelCells;
	// Inked, the slope is read across a few cells, and what its lines are drawn from is read here,
	// before anything branches, since past a branch screen-space rates are undefined.
	vec2 cellHere = uTileCell + place;
	vec2 slopeHere = vec2(eastward.r, southward.r) * uSlope;
	// How steeply the ground falls away to either side: none on a valley's floor.
	vec2 fallHere = max(vec2(0.0), ground.r - vec2(min(toEast.r, toWest.r), min(toSouth.r, toNorth.r))) * 2.0 * uSlope;
	float landStroke = 0.0;
	float outlineInk = 0.0;
	float forestEdgeInk = 0.0;
	if (INKED) {
		landStroke = landStrokeAt(cellHere);
		vec2 reachX = vec2(texel.x * uInkedLines.w, 0.0);
		vec2 reachY = vec2(0.0, texel.y * uInkedLines.w);
		slopeHere = vec2(
			texture(uGround, uv + reachX).r - texture(uGround, uv - reachX).r,
			texture(uGround, uv + reachY).r - texture(uGround, uv - reachY).r
		) * uSlope / uInkedLines.w;
		float lit = (uLight.z - slopeHere.x * uLight.x - slopeHere.y * uLight.y) / sqrt(dot(slopeHere, slopeHere) + 1.0);
		float shade = clamp((uLight.z - lit) / uLight.z, 0.0, 1.0);
		float deep = shade + uHardness * shade * (1.0 - shade) + uPaint.y * landStroke;
		float rate = length(vec2(dFdx(deep), dFdy(deep)));
		float fromStep = abs(deep - uLightSteps.x);
		if (rate > 0.0 && fromStep < uOutline.y) {
			float strength = smooth01((rate / pixelCells * uOutline.z - uOutline.w) / uOutline.w);
			outlineInk = strength * clamp(uOutline.x * 0.5 / pixelCells - fromStep / rate + 0.5, 0.0, 1.0);
		}
		float coverRate = length(vec2(dFdx(ground.b), dFdy(ground.b)));
		float crowns = clamp((1.0 / grainPixels - ${float(INKED.crownFromPx)}) / ${float(INKED.crownRangePx)}, 0.0, 1.0);
		if (coverRate > 0.0 && ground.b > 0.0 && ground.b < 1.0 && crowns < 1.0) {
			forestEdgeInk = (1.0 - crowns) * clamp(uForestLine.y * 0.5 / pixelCells - abs(ground.b - uForestLine.x) / coverRate + 0.5, 0.0, 1.0);
		}
	}
	// The shore is drawn where the distance crosses zero, softened over one pixel.
	float sea = 1.0 - clamp(ground.g / max(fwidth(ground.g), ${float(SHORE_PIXEL_FLOOR)}) + 0.5, 0.0, 1.0);

	// The stretch of watercourse whose bank is nearest, among those listed for this square.
	float bank = ${float(NO_RIVER_CELLS)};
	float axis = ${float(NO_RIVER_CELLS)};
	float halfWidth = 0.0;
	float held = 0.0;
	vec2 away = vec2(0.0);
	if (uHasRivers > 0.5) {
		ivec2 square = clamp(ivec2(floor(place / ${float(SURFACE_TILE_CELLS / RIVERS.buckets)})), ivec2(0), ivec2(${RIVERS.buckets - 1}));
		for (int list = 0; list < ${RIVER_LIST_TEXELS}; list++) {
			vec4 listed = texelFetch(uRivers, ivec2(square.x * ${RIVER_LIST_TEXELS} + list, square.y), 0);
			for (int slot = 0; slot < ${RGBA}; slot++) {
				if (listed[slot] < 0.0) break;
				int at = int(listed[slot]) * ${STRETCH_TEXELS};
				ivec2 texel = ivec2(at % ${RIVER_TEXTURE_WIDTH}, ${RIVER_LIST_ROWS} + at / ${RIVER_TEXTURE_WIDTH});
				vec4 ends = texelFetch(uRivers, texel, 0);
				vec3 halves = texelFetch(uRivers, texel + ivec2(1, 0), 0).xyz;
				vec2 run = ends.zw - ends.xy;
				float lengthSquared = dot(run, run);
				float along = lengthSquared > 0.0 ? clamp(dot(place - ends.xy, run) / lengthSquared, 0.0, 1.0) : 0.0;
				vec2 off = place - ends.xy - run * along;
				float fromAxis = length(off);
				float halfHere = mix(halves.x, halves.y, along);
				if (fromAxis - halfHere < bank) {
					bank = fromAxis - halfHere;
					axis = fromAxis;
					halfWidth = halfHere;
					held = halves.z;
					// Beside a stretch the bank lies straight across it, to the side the point is on;
					// past an end it curves round it. On the axis itself the offset gives no
					// direction: there the answer is straight across, either way.
					vec2 straight = lengthSquared > 0.0 ? vec2(-run.y, run.x) / sqrt(lengthSquared) : vec2(0.0);
					if ((along > 0.0 && along < 1.0) || fromAxis <= 0.0) {
						away = dot(off, straight) >= 0.0 ? straight : -straight;
					} else {
						away = off / fromAxis;
					}
				}
			}
			if (listed.a < 0.0) break;
		}
	}
	// The sea, the lakes and the watercourses running into them are one body of water, whose
	// edge rounds the corner from shore to bank.
	float wet = sea;
	float offshore = -ground.g;
	float across = ${float(NO_RIVER_CELLS)};
	vec2 ownWater = vec2(0.0);
	vec2 toLand = vec2(eastward.g, southward.g);
	if (bank < ${float(NO_RIVER_CELLS)}) {
		vec2 body = joined(halfWidth - axis, offshore, min(halfWidth * ${float(MOUTH.roundOfHalf)}, ${float(MOUTH.roundMostCells)}));
		// The water's share of a pixel: what lies inside its edge, less what lies beyond a
		// watercourse's other bank, so a stream thinner than a pixel fades instead of flickering.
		float beyond = clamp((-halfWidth - axis) / pixelCells + 0.5, 0.0, 1.0);
		wet = max(sea, clamp(body.x / pixelCells + 0.5, 0.0, 1.0) - beyond);
		offshore = body.x;
		float seaward = length(toLand);
		toLand = body.y * away + (1.0 - body.y) * (seaward > 0.0 ? toLand / seaward : vec2(0.0));
		// The bank across the water matters only where the water is the course's own.
		if (body.y >= 1.0) across = halfWidth + axis;
		ownWater = body.y * vec2(held, 1.0 - held);
	}

	// Only a pixel with water in it reads the sea floor, at this point of the world: a frame
	// holds its coarse grid's origin in its own cells, then how many of the ground's cells one
	// of them spans. Past a branch a texture has no screen-space rates to choose a level by, so
	// the level is named.
	vec2 cell = uTileCell + place;
	float speck = speckAt(cell);
	vec3 water = vec3(0.0);
	if (wet > 0.0) {
		water = waterColor(depthTone(cell, pixelCells), cell, pixelCells, offshore, across, toLand, ownWater);
		if (wet >= 1.0) {
			if (INKED) speck += uPaint.x * uPaint2.z * waterStrokeAt(cell, ${float(INKED.strokeAt)});
			finalColor = vec4(min(water * speck, 1.0), 1.0);
			return;
		}
	}
	float east = slopeHere.x;
	float south = slopeHere.y;
	float ink = ground.b > 0.0 ? forestEdgeInk : outlineInk;
	// Steep ground sheds snow: by the slope of the ground itself, as it is lit.
	float steep = length(vec2(east, south));
	// The climate here: how wet the land is, and how warm, which is colder the higher it stands.
	vec4 climate = climateAt(cell, ground.r);
	float warmth = climate.x;
	float cold = climate.y;
	float hot = climate.z;
	float wetness = climate.w;
	float fallen = smooth01((uSnowAt.x - warmth) / uSnowAt.y);
	float snowLit = uSnow.a > 0.0 ? min(1.0, ${float(LIT.bySnow)} * fallen) : 0.0;

	float density = ground.b;
	// Trees hide the ground they stand on, and how it is worn. An inked surface has its strokes.
	if (!INKED && density < 1.0) {
		vec2 worn = (1.0 - max(0.0, density)) * wornBy(cell, vec2(east, south));
		east += worn.x;
		south += worn.y;
	}
	bool leafy = uFoliage.x + uFoliage.y > 0.0;
	float canopy = 0.0;
	float crownTone = 0.0;
	float needles = 0.0;
	vec3 trees = climate.yzw;
	float stray = 0.0;
	float dusted = 1.0;
	if (density > 0.0) {
		float detail = clamp((${float(GRAIN.fadeFromPixelsPerGrain)} - grainPixels) / ${float(GRAIN.fadeRange)}, 0.0, 1.0);
		vec2 crownAt = grain;
		if (uFoliage.x * detail > 0.0) {
			vec2 eastAt = grain / ${float(FOLIAGE.bendOfGrain)} + ${float(FOLIAGE.bendAt.x)};
			vec2 southAt = grain / ${float(FOLIAGE.bendOfGrain)} + ${float(FOLIAGE.bendAt.y)};
			crownAt += uFoliage.x * (1.0 - ${float(FOLIAGE.smootherInCold)} * cold * (1.0 - snowLit)) * detail
				* vec2(${layersRead('eastAt', 'uFoliageLayers', FOLIAGE.layers)}, ${layersRead('southAt', 'uFoliageLayers', FOLIAGE.layers)});
		}
		ivec2 cell = ivec2(floor(crownAt));
		ivec2 best = cell;
		vec2 at = vec2(0.0);
		float radius = 1.0;
		float inside = -1.0e9;
		for (int dj = -1; dj <= 1; dj++) {
			for (int di = -1; di <= 1; di++) {
				ivec2 c = cell + ivec2(di, dj);
				vec2 point = vec2(c) + 0.5 + ${float(GRAIN.jitter)} * (vec2(unit(c, ${GRAIN.saltX}u), unit(c, ${GRAIN.saltY}u)) - 0.5);
				float r = ${float(GRAIN.radius)} * (1.0 + ${float(GRAIN.sizeSpread)} * (2.0 * unit(c, ${GRAIN.saltSize}u) - 1.0));
				vec2 from = crownAt - point;
				float over = 1.0 - dot(from, from) / (r * r);
				// Inked, only a mound that stands is outlined, so only one counts.
				if (INKED && over > inside && density < 1.0) {
					vec2 standsAt = (point * uMoundCells - uTileCell + ${float(SURFACE_MARGIN)}) * texel;
					if (unit(c, ${GRAIN.saltKeep}u) >= texture(uGround, standsAt).b) continue;
				}
				if (over > inside) {
					best = c;
					at = point;
					radius = r;
					inside = over;
				}
			}
		}
		float cover = 0.0;
		float crowns = clamp((1.0 / grainPixels - ${float(INKED.crownFromPx)}) / ${float(INKED.crownRangePx)}, 0.0, 1.0);
		if (INKED && crowns > 0.0 && inside > 0.0) {
			vec2 off = grain - at;
			float span = length(off) * length(uLight.xy);
			float shaded = span > 0.0 ? -dot(off, uLight.xy) / span : 0.0;
			float share = uCrown.y + (1.0 - uCrown.y) * smooth01(0.5 + 0.5 * shaded);
			float fromRim = inside * radius * 0.5;
			ink = max(ink, crowns * clamp((uCrown.x / uMoundCells * share - fromRim) / (pixelCells / uMoundCells) + 0.5, 0.0, 1.0));
		}
		if (inside > 0.0) {
			vec2 there = (at * uMoundCells - uTileCell + ${float(SURFACE_MARGIN)}) * texel;
			if (INKED || unit(best, ${GRAIN.saltKeep}u) < texture(uGround, there).b) {
				// A crown is a pillow, level at its top and rim; in a cold climate a tree is a
				// spire, a cone as steep at its tip as at its rim; in a hot one a broad crown,
				// level across its top and steep at its rim, and the trees that stand above the
				// rest tall round crowns among them.
				float pillow = ${float(GRAIN.pillow)} * inside * (1.0 - inside);
				float crown = 2.0 * pillow / (radius * radius);
				float fromTip = max(${float(GRAIN.spireTip)}, sqrt(1.0 - inside));
				float spire = ${float(GRAIN.spire)} / (radius * radius * fromTip);
				float fromTop = 1.0 - inside;
				float height = unit(best, ${GRAIN.saltEmergent}u);
				float broad = height < ${float(GRAIN.emergentShare)}
					? crown * ${float(GRAIN.emergentHeight)}
					: ${float(GRAIN.broadRim)} * fromTop * fromTop / (radius * radius);
				vec3 own = treeClimate(height, climate.yzw);
				float slope = -uCanopyRelief * detail * (mix(crown, spire, own.x) + (broad - crown) * own.y);
				trees = mix(trees, own, detail);
				stray = treeStray(height) * detail;
				dusted = mix(1.0, treeSnow(height), detail);
				east += slope * (crownAt.x - at.x);
				south += slope * (crownAt.y - at.y);
				if (detail > 0.0) {
					if (uFoliage.y > 0.0) {
						vec2 eastAt = grain / ${float(FOLIAGE.clumpOfGrain)} + ${float(FOLIAGE.clumpAt.x)};
						vec2 southAt = grain / ${float(FOLIAGE.clumpOfGrain)} + ${float(FOLIAGE.clumpAt.y)};
						float clumps = uFoliage.y * (1.0 - ${float(FOLIAGE.fainterInCold)} * cold) * detail;
						east += clumps * (${layersRead('eastAt', 'uFoliageLayers.zw', FOLIAGE.layers)});
						south += clumps * (${layersRead('southAt', 'uFoliageLayers.zw', FOLIAGE.layers)});
					}
					crownTone = uFoliage.z * detail * (2.0 * unit(best, ${FOLIAGE.saltTone}u) - 1.0);
				}
				cover = smooth01(inside / ${float(GRAIN.rim)});
				if (leafy && snowLit > 0.0 && detail > 0.0) {
					vec2 clumpAt = grain / ${float(SNOWED.clumpOfGrain)} + ${float(SNOWED.clumpAt)};
					float clump = ${layersRead('clumpAt', 'uSnowLayers', FOLIAGE.layers)};
					dusted = mix(1.0, treeSnow(height) * snowOnTree(best, crownAt - at, radius, inside, clump), detail);
					needles = (INKED ? ${float(SNOWED.needlesInked)} : ${float(SNOWED.needles)}) * snowLit * cover * detail;
				}
			}
		}
		float grained = ${float(GRAIN.groundShare)} * density + ${float(1 - GRAIN.groundShare)} * cover;
		canopy = grained * detail + ${float(GRAIN.average)} * density * (1.0 - detail);
		crownTone *= canopy;
	}

	Farmed fields = Farmed(vec3(0.0), 0.0, 0.0, vec2(0.0));
	if (WORKED && ground.b < 0.0) {
		fields = farmedAt(cell, -ground.b, climate, pixelCells, texel);
		if (INKED) {
			// The light of an inked look falls in steps, which would turn rows into spots, so rows are painted.
			float toLight = length(uLight.xy);
			if (toLight > 0.0) fields.tone -= uFieldsTone.w * dot(fields.rowSlope, uLight.xy) / toLight;
		} else {
			east += uFieldsTone.w * fields.rowSlope.x;
			south += uFieldsTone.w * fields.rowSlope.y;
		}
	}
	float sand = WORKED ? max(0.0, -ground.a) : 0.0;
	if (WORKED && sand > 0.0) {
		vec2 climb = uDunesShape.y * sand * duneSlope(cell, pixelCells) * uDunesShape.zw;
		east += climb.x;
		south += climb.y;
	}

	// The edge under a silhouette: look north; where the ground stops being drawn higher up
	// the page and comes back down, it has folded out of sight.
	// Where no ground of the tile is steep enough to fold, there is no edge to look for.
	float edge = 0.0;
	if (uFolds > 0.5 && uEdge.a > 0.0 && uLiftCells > 0.0) {
		float here = vSample.y - ground.r * uLiftCells;
		float lowest = here;
		float last = here;
		for (int n = 1; n <= ${EDGE.steps}; n++) {
			float north = float(n) * ${float(EDGE.stepOfCell)};
			last = vSample.y - north - texture(uGround, uv - vec2(0.0, north * texel.y)).r * uLiftCells;
			lowest = min(lowest, last);
		}
		float fold = smooth01((last - lowest) / (${float(EDGE.fullFoldOfWidth)} * uEdgeWidthCells));
		edge = INKED
			? clamp((uEdgeWidthCells * (uInkedLines.x + (1.0 - uInkedLines.x) * fold) - (here - lowest)) / pixelCells + 0.5, 0.0, 1.0)
				* smooth01(fold / uInkedLines.y)
			: (1.0 - smooth01((here - lowest) / uEdgeWidthCells)) * fold;
	}

	float lit = (uLight.z - east * uLight.x - south * uLight.y) / sqrt(east * east + south * south + 1.0);
	float shade = clamp((uLight.z - lit) / uLight.z, 0.0, 1.0);
	// Harder shading deepens the half-shades.
	float shadow = shade + uHardness * shade * (1.0 - shade);
	float highlight = clamp((lit - uLight.z) / (1.0 - uLight.z), 0.0, 1.0);
	highlight *= 1.0 - (1.0 - uFoliage.w) * canopy;
	float hatch = 0.0;
	float evenHatch = 0.0;
	vec2 paint = vec2(0.0);
	if (INKED) {
		float ragged = uPaint.y * landStroke;
		float deep = shadow + ragged;
		shadow = inSteps(deep);
		highlight = uLightTones.w * smooth01((highlight + ragged - uLightSteps.z) / uLitSoftness + 0.5);
		float dark = clamp((deep - uHatch.x) / (1.0 - uHatch.x), 0.0, 1.0);
		if (dark > 0.0) {
			vec2 page = vec2(cell.x, cell.y - ground.r * uLiftCells);
			float weight = uHatchWeight.y + (uHatchWeight.z - uHatchWeight.y) * smooth01(dark / uHatch.z);
			hatch = hatchAt(page, uHatchAcross.xy, weight, 0.0, pixelCells);
			evenHatch = weight;
			float deeper = clamp((deep - uHatchWeight.x) / (1.0 - uHatchWeight.x), 0.0, 1.0);
			if (deeper > 0.0) {
				float crossWeight = uHatchWeight.y + (uHatchWeight.z - uHatchWeight.y) * smooth01(deeper / uHatch.z);
				hatch = max(hatch, hatchAt(page, uHatchAcross.zw, crossWeight, ${float(INKED.crossAt)}, pixelCells));
				evenHatch = max(evenHatch, crossWeight);
			}
		}
		float patches = inkedNoise(cell / uPaint.z + ${float(INKED.patchAt)}, uPatchWeights);
		paint = vec2(max(0.0, patches), max(0.0, -patches));
	}
	// Bare rock: high ground, and in a print ground that falls away steeply.
	float high = smooth01(ground.r / uTintFullM);
	float tint = INKED ? high : high + (1.0 - high) * uTintSteep.y * smooth01(2.0 * length(fallHere) / uTintSteep.x - 1.0);
	// The ground is a cold climate's, a mild one's or a hot one's, dry and wet.
	vec3 dryGround = mix(mix(uPaper, uColdDry, cold), uHotDry, hot);
	// The paint is mixed into the dry ground, under every tone laid over it.
	dryGround = mix(mix(dryGround, uPaintWarm, uPaint.w * paint.x), uPaintCool, uPaint2.x * paint.y);
	vec3 wetGround = mix(mix(uWet.rgb, uColdWet, cold), uHotWet, hot);
	// High ground holds less: the wet tone thins as the height's tone deepens.
	vec3 color = mix(dryGround, wetGround, uWet.a * wetness * (1.0 - tint));
	color = mix(color, mix(mix(uTint.rgb, uTintCold, cold), uTintHot, hot), uTint.a * tint);
	// Low ground and forest follow the climate: each runs from its dry color to its soaked
	// one, the soaked one a hot climate's in the heat, and all of it a cold climate's in the
	// cold. Snow lies over the ground and under the trees, less of it on steep ground.
	vec3 low = mix(mix(uFlatDry, mix(uFlat.rgb, uFlatHot, hot), wetness), uFlatCold, cold);
	color = mix(color, low, uFlat.a * max(0.0, ground.a));
	if (WORKED && sand > 0.0) {
		color = mix(color, mix(mix(uDunes.rgb, uDunesCold, cold), uDunesHot, hot), uDunes.a * smooth01(sand));
	}
	if (WORKED && ground.b < 0.0) {
		float strength = uFieldsTone.x * (1.0 - uFieldsTone.y * cold) * (1.0 - uFieldsTone.z * hot);
		float grown = fields.crops.x + fields.crops.y + fields.crops.z;
		// Mix the crops by their shares. Drawn one over another, the last crop would show the most.
		if (grown > 0.0) color = mix(color, mat3(uFieldLeaf, uFieldGrain, uFieldPlowed) * fields.crops / grown, strength * grown);
		color *= 1.0 + fields.tone;
	}
	float snow = fallen * (1.0 - uSnowShed.y * smooth01(2.0 * steep / uSnowShed.x - 1.0));
	color = mix(color, uSnow.rgb, uSnow.a * snow);
	// The lines between fields show through snow.
	if (WORKED && ground.b < 0.0) {
		color = mix(color, uFieldLine, uFieldsTone.x * fields.line * (1.0 - ${float(1 - FIELDS.lineInSnow)} * snow));
	}
	vec3 soakedLeaves = mix(uCanopy.rgb, uCanopyHot, trees.y);
	vec3 leaves = mix(mix(uCanopyDry, soakedLeaves, trees.z), uCanopyCold, trees.x);
	// A cold tree strays from the cold's one color as far as a mild one does from its own.
	leaves += trees.x * stray * (soakedLeaves - uCanopyDry);
	color = mix(color, leaves, mix(uCanopy.a * canopy, 1.0, needles));
	color = mix(color, uShadow.rgb, uShadow.a * shadow) * (1.0 + crownTone);
	// The light takes some of the hue of what it falls on, and is the snow's color among snow, which its own would stain.
	vec3 ownHue = color / max(max(color.r, color.g), max(color.b, ${float(1 / BYTE_MAX)}));
	vec3 light = mix(
		uHighlight.rgb * mix(vec3(1.0), ownHue, ${float(LIT.ownHue)}),
		mix(uSnow.rgb, vec3(1.0), ${float(LIT.glint)}),
		snowLit
	);
	color = mix(color, light, uHighlight.a * highlight);
	// Trees hold a share of the snow that lies under them, one a little more than the next: over
	// their light and shade alike, so a crown in shade still reads as dusted.
	float onTrees = leafy
		? min(${float(SNOWED.most)}, snow * canopy * dusted) * (1.0 - ${float(SNOWED.inShade)} * clamp(shadow, 0.0, 1.0))
		: min(1.0, snow * canopy * dusted);
	color = mix(color, uSnow.rgb, uSnow.a * uSnowOnTrees * onTrees);
	color = mix(color, uEdge.rgb, uEdge.a * edge);
	if (INKED) {
		// Under snow the hatching of trees is most of the way the tone it averages.
		hatch = mix(hatch, evenHatch, ${float(INKED.evenInSnow)} * snowLit * canopy);
		color = mix(color, uEdge.rgb, max(uHatch.y * hatch, uInkedLines.z * ink));
		speck += uPaint.x * landStroke;
	}
	vec3 shown = min(mix(color, water, wet) * speck, 1.0);
	// What people put on the map lies over the finished ground: a realm's band inside its edge,
	// then the line of a border that runs overland, each on the land's share of the pixel.
	if (uHasRealms > 0.5) {
		vec3 held = realmAt(vSample);
		float inside = max(held.y, 0.0);
		float land = 1.0 - wet;
		if (held.x > 0.5 && held.x < uRealmCount + 0.5) {
			float band = (uRealmFlat.y > 0.0
					? uRealmFlat.x * clamp((uRealmFlat.y - inside) / pixelCells + 0.5, 0.0, 1.0)
					: uRealmBand.x * smooth01(1.0 - inside / uRealmBand.y))
				+ uRealmBand.z * clamp((uRealmBand.w - inside) / pixelCells + 0.5, 0.0, 1.0);
			shown = mix(shown, realmColor(held.x), band * land);
		}
		float border = clamp((uRealmLineCells * 0.5 - held.z) / pixelCells + 0.5, 0.0, 1.0);
		shown = mix(shown, uRealmLine.rgb, uRealmLine.a * border * land);
	}
	finalColor = vec4(shown, 1.0);
}`;

const SEA_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vUv;

void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vUv = aPosition;
}`;

const SEA_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 finalColor;
// Where the quad lies, in the ground's cells: its corner, and how far it reaches.
uniform vec4 uSeaQuad;
${TEXTURE}
void main() {
	// Where a point of the quad lies, in the ground's cells. Past the sea floor's grid the
	// water is as at the grid's edge, as the coarse fields read everywhere.
	vec2 cell = uSeaQuad.xy + vUv * uSeaQuad.zw;
	float pixelCells = fwidth(cell.x);
	pixelSpan = pixelCells;
	vec3 water = withIce(
		waterTone(cell, depthTone(cell, pixelCells)),
		frozen(cell, pixelCells),
		0.0
	);
	float speck = speckAt(cell);
	if (INKED) speck += uPaint.x * uPaint2.z * waterStrokeAt(cell, ${float(INKED.strokeAt)});
	finalColor = vec4(min(water * speck, 1.0), 1.0);
}`;

/** What a program is made to draw: what it leaves out costs its tiles nothing. */
interface Drawing {
	/** The inked surface (PLAN D129). */
	inked: boolean;
	/** Farmland and dunes. */
	worked?: boolean;
}

/**
 * A shader's text with the code for some of what a surface may hold, or without it. A branch on a
 * uniform costs every pixel even where it is not taken. On the heavy world Atlas's frame took
 * 13.2 ms at 2× with the inked code in it, where it took 11.5 without. Farmland and dunes in every
 * tile's program took nearly 3 ms more at 1×, on a world with neither.
 */
function made(source: string, { inked, worked = false }: Drawing): string {
	return source.replace(
		'precision highp float;',
		`precision highp float;\n#define INKED ${inked}\n#define WORKED ${worked}`,
	);
}

/** Whether a tile holds farmland or dunes, which its cover and its low ground tell by being negative. */
function isWorked({ canopy, flat }: SurfaceItem): boolean {
	const below = (value: number) => value < 0;
	return Boolean(canopy?.some(below) || flat?.some(below));
}

/** Where each of a tile's fields lies among the channels of its ground texture. */
const GROUND = { heights: 0, inland: 1, canopy: 2, flat: 3 } as const;

/** IEEE 754 half-float bits of a number: what the ground texture stores. */
const scratch = new Float32Array(1);
const scratchBits = new Uint32Array(scratch.buffer);
const HALF_EXPONENT_BIAS = 15;
const SINGLE_EXPONENT_BIAS = 127;
const HALF_MANTISSA_BITS = 10;
const SINGLE_MANTISSA_BITS = 23;
const HALF_EXPONENT_MAX = 31;
const SIGN_SHIFT_SINGLE = 31;
const SIGN_SHIFT_HALF = 15;

function toHalf(value: number): number {
	scratch[0] = value;
	return halfOfBits(scratchBits[0] ?? 0);
}

/** The half-float bits of a single-precision number given by its own bits. */
function halfOfBits(bits: number): number {
	const sign = (bits >>> SIGN_SHIFT_SINGLE) << SIGN_SHIFT_HALF;
	const exponent =
		((bits >>> SINGLE_MANTISSA_BITS) & BYTE_MAX) - SINGLE_EXPONENT_BIAS + HALF_EXPONENT_BIAS;
	const mantissa = bits & ((1 << SINGLE_MANTISSA_BITS) - 1);
	const dropped = SINGLE_MANTISSA_BITS - HALF_MANTISSA_BITS;
	if (exponent <= 0) {
		// Too small for a normal half: a subnormal, or zero below that.
		if (exponent < -HALF_MANTISSA_BITS) return sign;
		const whole = mantissa | (1 << SINGLE_MANTISSA_BITS);
		return sign | (whole >>> (dropped + 1 - exponent));
	}
	if (exponent >= HALF_EXPONENT_MAX) return sign | (HALF_EXPONENT_MAX << HALF_MANTISSA_BITS);
	// Rounded to nearest; a carry out of the mantissa rightly bumps the exponent.
	const half = 1 << (dropped - 1);
	return (
		(sign | (exponent << HALF_MANTISSA_BITS) | (mantissa >>> dropped)) +
		((mantissa & half) !== 0 ? 1 : 0)
	);
}

/**
 * Channels per cell in a coarse field's texture: two values, of which a field may use one.
 * Two half-floats make four bytes, so rows of any width meet the GPU's four-byte row
 * alignment.
 */
const COARSE_CHANNELS = 2;

/**
 * Fills one channel of a tile's ground texture with a field's values as half floats. The
 * values are read by their bits where they lie: every tile of a map is filled when it opens.
 */
function fillChannel(texture: Uint16Array, channel: number, values: Float32Array): void {
	const bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
	for (let k = 0; k < bits.length; k++) {
		texture[k * GROUND_CHANNELS + channel] = halfOfBits(bits[k] ?? 0);
	}
}

/**
 * A coarse field's values as a texture, a second set of them in its second channel; a single
 * cell holding `empty` when there is no field.
 */
function coarseTexture(
	grid: CoarseGrid | undefined,
	values: Float32Array | undefined,
	second?: Float32Array,
	empty: readonly [number, number] = [0, 0],
) {
	const held = values ?? Float32Array.of(empty[0]);
	const other = second ?? (values ? undefined : Float32Array.of(empty[1]));
	const cells = new Uint16Array(held.length * COARSE_CHANNELS);
	for (let k = 0; k < held.length; k++) {
		cells[k * COARSE_CHANNELS] = toHalf(held[k] ?? 0);
		if (other) cells[k * COARSE_CHANNELS + 1] = toHalf(other[k] ?? 0);
	}
	return new BufferImageSource({
		resource: cells,
		width: grid?.width ?? 1,
		height: grid?.height ?? 1,
		format: 'rg16float',
		alphaMode: 'no-premultiply-alpha',
		scaleMode: 'linear',
		addressMode: 'clamp-to-edge',
	});
}

/**
 * The land's climate as a texture: wetness, then warmth at sea level. With no climate the land
 * is parched and temperate.
 */
function climateTexture(climate: ClimateField | undefined) {
	return coarseTexture(climate, climate?.wetness, climate?.warmth, [0, TEMPERATE]);
}

/** Where a coarse grid lies, for the shader: its origin in its own cells, then a cell's size in the ground's. */
function coarseFrame(grid: CoarseGrid, cellM: number): [number, number, number, number] {
	return [grid.originI, grid.originJ, grid.cellM / cellM, grid.cellM / cellM];
}

/** The part of the page a sea floor's grid lies over. */
export function seaBounds({ cellM, originI, originJ, width, height }: SeaField): Bounds {
	return {
		minX: originI * cellM,
		minY: originJ * cellM,
		maxX: (originI + width) * cellM,
		maxY: (originJ + height) * cellM,
	};
}

/** The surface's noise lattice as a texture that repeats: one byte a point, blended between points. */
function noiseTexture(): BufferImageSource {
	return new BufferImageSource({
		resource: noiseLattice(),
		width: NOISE.period,
		height: NOISE.period,
		format: 'r8unorm',
		alphaMode: 'no-premultiply-alpha',
		scaleMode: 'linear',
		addressMode: 'repeat',
	});
}

/** A tile's watercourses as a texture (see `RIVER_LIST_TEXELS`); a single empty texel when it has none. */
function riverTexture(rivers: TileRivers | undefined): BufferImageSource {
	const stretches = (rivers?.stretches.length ?? 0) / RIVERS.values;
	const stretchRows = Math.ceil((stretches * STRETCH_TEXELS) / RIVER_TEXTURE_WIDTH);
	const width = rivers ? RIVER_TEXTURE_WIDTH : 1;
	const height = rivers ? RIVER_LIST_ROWS + stretchRows : 1;
	const texels = new Float32Array(width * height * RGBA);
	if (rivers) {
		texels.set(rivers.near);
		for (let i = 0; i < stretches; i++) {
			const from = i * RIVERS.values;
			const to = (RIVER_LIST_ROWS * RIVER_TEXTURE_WIDTH + i * STRETCH_TEXELS) * RGBA;
			texels.set(rivers.stretches.subarray(from, from + RIVERS.values), to);
		}
	}
	return new BufferImageSource({
		resource: texels,
		width,
		height,
		format: 'rgba32float',
		alphaMode: 'no-premultiply-alpha',
		// Read texel by texel: float textures cannot be filtered everywhere.
		scaleMode: 'nearest',
		addressMode: 'clamp-to-edge',
	});
}

/**
 * Whose land a tile's ground is, as a texture: for each sample, how far the nearest edge of
 * any territory lies, who holds it, how much farther the nearest edge that runs overland lies,
 * and its holder's color;
 * a single texel of no one's land when the tile has no realms.
 */
function realmTexture(realms: TileRealms | undefined): BufferImageSource {
	const side = realms ? S : 1;
	const texels = new Uint16Array(side * side * RGBA);
	if (realms) {
		const { holders, colors, edges, toBorder } = realms;
		for (let k = 0; k < holders.length; k++) {
			const holder = holders[k] ?? 0;
			texels[k * RGBA] = toHalf(edges[k] ?? 0);
			texels[k * RGBA + 1] = toHalf(holder);
			texels[k * RGBA + 2] = toHalf(toBorder[k] ?? 0);
			texels[k * RGBA + 3] = toHalf(holder > 0 ? (colors[holder - 1] ?? 0) : 0);
		}
	}
	return new BufferImageSource({
		resource: texels,
		width: side,
		height: side,
		format: 'rgba16float',
		alphaMode: 'no-premultiply-alpha',
		// Read sample by sample: who holds a point is told between samples, never blended.
		scaleMode: 'nearest',
		addressMode: 'clamp-to-edge',
	});
}

/** Frees a tile's triangles; the corners they pick among are shared and stay. */
function releaseTriangles(geometry: Geometry): void {
	geometry.indexBuffer.destroy();
	geometry.destroy();
}

/** How finely tiles are drawn at a magnification. */
interface Detail {
	/** Tells one detail from another: tiles drawn for the same key need nothing new. */
	key: string;
	/** Ground is drawn within this, in meters of height, of where every corner puts it. */
	withinM: number;
	/** Nothing is drawn finer than every this-many-th corner. */
	finest: number;
}

/** A tile as drawn: its mesh, and what it takes to draw it at another detail. */
interface DrawnTile {
	mesh: Mesh<Geometry, Shader>;
	relief: TileRelief;
	/** The detail the mesh's triangles are for. */
	detail: string;
	/** The triangles built so far, by detail, oldest first. */
	geometries: Map<string, Geometry>;
	/** The most the ground falls from one sample to the next one north of it, in meters. */
	northFallM: number;
	/** Whether it holds farmland or dunes. */
	worked: boolean;
	/** The tile's own uniforms. */
	own: UniformGroup;
}

function tileProgram(name: string, drawing: Drawing): GlProgram {
	return GlProgram.from({ vertex: VERTEX, fragment: made(FRAGMENT, drawing), name });
}

/** Draws surface items. A few programs, one grid of corners and one set of tones serve every tile. */
export class SurfaceRenderer {
	/** The tiles' programs, for ground with farmland or dunes and for ground with neither, inked or not; each is compiled when first drawn with. */
	private readonly programs = {
		print: {
			plain: tileProgram('surface', { inked: false }),
			worked: tileProgram('surface-worked', { inked: false, worked: true }),
		},
		inked: {
			plain: tileProgram('surface-inked', { inked: true }),
			worked: tileProgram('surface-inked-worked', { inked: true, worked: true }),
		},
	};
	private readonly seaPrograms = {
		print: GlProgram.from({
			vertex: SEA_VERTEX,
			fragment: made(SEA_FRAGMENT, { inked: false }),
			name: 'sea',
		}),
		inked: GlProgram.from({
			vertex: SEA_VERTEX,
			fragment: made(SEA_FRAGMENT, { inked: true }),
			name: 'sea-inked',
		}),
	};
	/** Whether the look is inked: which of each program the tiles and the sea are drawn with. */
	private inkedLook = false;
	/** The corners of a tile's grid: every tile's triangles pick among these. */
	private readonly corners: Buffer;
	/** How far a meter of height lifts ground up the page, in cells. */
	private liftCells = 0;
	/** The width of a cell on screen, in device pixels. */
	private cellPx = 0;
	private detail: Detail = { key: '', withinM: 0, finest: 1 };
	/** The look's texture: how strong and how large its grain and the wander of the water's bands are. */
	private texture = {
		wander: 0,
		wanderCells: 1,
		grain: 0,
		grainCells: 1,
		moundCells: 1,
		gullyCells: 1,
		bumpCells: 1,
	};
	/** The inked look, where the look is inked, and the cell it was measured in: its textures' weights follow how large a pixel is. */
	private inked: { look: InkedLook; cellM: number } | undefined;
	private readonly tones = new UniformGroup({
		uLiftCells: { value: 0, type: 'f32' },
		uLight: { value: new Float32Array(3), type: 'vec3<f32>' },
		uSlope: { value: 0, type: 'f32' },
		uTintFullM: { value: 1, type: 'f32' },
		uTintCold: { value: new Float32Array(3), type: 'vec3<f32>' },
		uTintHot: { value: new Float32Array(3), type: 'vec3<f32>' },
		uTintSteep: { value: new Float32Array([1, 0]), type: 'vec2<f32>' },
		uMoundCells: { value: 1, type: 'f32' },
		uCanopyRelief: { value: 0, type: 'f32' },
		uPaper: { value: new Float32Array(3), type: 'vec3<f32>' },
		uColdDry: { value: new Float32Array(3), type: 'vec3<f32>' },
		uColdWet: { value: new Float32Array(3), type: 'vec3<f32>' },
		uHotDry: { value: new Float32Array(3), type: 'vec3<f32>' },
		uHotWet: { value: new Float32Array(3), type: 'vec3<f32>' },
		uGroundAt: { value: new Float32Array([0, 1, 2, 3]), type: 'vec4<f32>' },
		uSnow: { value: new Float32Array(4), type: 'vec4<f32>' },
		uSnowAt: { value: new Float32Array([0, 1]), type: 'vec2<f32>' },
		uSnowShed: { value: new Float32Array([1, 0]), type: 'vec2<f32>' },
		uSnowOnTrees: { value: 0, type: 'f32' },
		uIce: { value: new Float32Array(4), type: 'vec4<f32>' },
		uIceBelow: { value: 0, type: 'f32' },
		uPatchLayers: { value: new Float32Array(2), type: 'vec2<f32>' },
		uWet: { value: new Float32Array(4), type: 'vec4<f32>' },
		uTint: { value: new Float32Array(4), type: 'vec4<f32>' },
		uFlat: { value: new Float32Array(4), type: 'vec4<f32>' },
		uCanopy: { value: new Float32Array(4), type: 'vec4<f32>' },
		uCanopyDry: { value: new Float32Array(3), type: 'vec3<f32>' },
		uCanopyCold: { value: new Float32Array(3), type: 'vec3<f32>' },
		uCanopyHot: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFlatDry: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFlatCold: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFlatHot: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFields: { value: new Float32Array(4), type: 'vec4<f32>' },
		uFieldsTone: { value: new Float32Array(4), type: 'vec4<f32>' },
		uFieldLeaf: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFieldGrain: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFieldPlowed: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFieldLine: { value: new Float32Array(3), type: 'vec3<f32>' },
		uDunes: { value: new Float32Array(4), type: 'vec4<f32>' },
		uDunesCold: { value: new Float32Array(3), type: 'vec3<f32>' },
		uDunesHot: { value: new Float32Array(3), type: 'vec3<f32>' },
		uDunesShape: { value: new Float32Array(4), type: 'vec4<f32>' },
		uHardness: { value: 0, type: 'f32' },
		uBands: { value: 0, type: 'f32' },
		uWanderCells: { value: 1, type: 'f32' },
		uWanderLayers: { value: new Float32Array(2), type: 'vec2<f32>' },
		uWanderRate: { value: 0, type: 'f32' },
		uGrainCells: { value: 1, type: 'f32' },
		uGrainLayers: { value: new Float32Array(3), type: 'vec3<f32>' },
		uFoliage: { value: new Float32Array([0, 0, 0, 1]), type: 'vec4<f32>' },
		uFoliageLayers: { value: new Float32Array(4), type: 'vec4<f32>' },
		uSnowLayers: { value: new Float32Array(2), type: 'vec2<f32>' },
		uWorn: { value: new Float32Array([0, 1, 0, 1]), type: 'vec4<f32>' },
		uGullyWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWornLayers: { value: new Float32Array(3), type: 'vec3<f32>' },
		uEdge: { value: new Float32Array(4), type: 'vec4<f32>' },
		uWaterShallow: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWaterCold: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWaterHot: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWaterDeep: { value: new Float32Array(3), type: 'vec3<f32>' },
		uCoast: { value: new Float32Array(4), type: 'vec4<f32>' },
		uEdgeWidthCells: { value: 1, type: 'f32' },
		uDeepAtM: { value: 1, type: 'f32' },
		uCoastWidthCells: { value: 1, type: 'f32' },
		uCoastLitShare: { value: 0, type: 'f32' },
		uCoastOwnShare: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
		uShadow: { value: new Float32Array(4), type: 'vec4<f32>' },
		uHighlight: { value: new Float32Array(4), type: 'vec4<f32>' },
		uRealmBand: { value: new Float32Array([0, 1, 0, 1]), type: 'vec4<f32>' },
		uRealmLine: { value: new Float32Array(4), type: 'vec4<f32>' },
		uRealmLineCells: { value: 0, type: 'f32' },
		uRealmCount: { value: 0, type: 'f32' },
		uInkedLines: { value: new Float32Array([1, 1, 0, 1]), type: 'vec4<f32>' },
		uLightSteps: { value: new Float32Array([0, 0, 0, 1]), type: 'vec4<f32>' },
		uLightTones: { value: new Float32Array(4), type: 'vec4<f32>' },
		uLitSoftness: { value: 1, type: 'f32' },
		uOutline: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
		uForestLine: { value: new Float32Array(2), type: 'vec2<f32>' },
		uCrown: { value: new Float32Array(2), type: 'vec2<f32>' },
		uRealmFlat: { value: new Float32Array(2), type: 'vec2<f32>' },
		uHatch: { value: new Float32Array([1, 0, 1, 1]), type: 'vec4<f32>' },
		uHatchAcross: { value: new Float32Array([1, 0, 0, 1]), type: 'vec4<f32>' },
		uHatchWeight: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
		uHatchSwing: { value: 1, type: 'f32' },
		uStroke: { value: new Float32Array([1, 1, 0, 0]), type: 'vec4<f32>' },
		uTurnedStroke: { value: new Float32Array([1, 1, 0, 0]), type: 'vec4<f32>' },
		uStrokeAlong: { value: new Float32Array([1, 0, 1, 0]), type: 'vec4<f32>' },
		uWaterStroke: { value: new Float32Array([1, 1, 0, 0]), type: 'vec4<f32>' },
		uWaterAlong: { value: new Float32Array([1, 0]), type: 'vec2<f32>' },
		uPaint: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
		uPaint2: { value: new Float32Array([0, 0, 0, 1]), type: 'vec4<f32>' },
		uWaterStrokeRate: { value: 0, type: 'f32' },
		uPaintWarm: { value: new Float32Array(3), type: 'vec3<f32>' },
		uPaintCool: { value: new Float32Array(3), type: 'vec3<f32>' },
		uStrokeWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uStrokeSwayWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uTurnedWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uTurnedSwayWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWaterWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uWaterSwayWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uTurnWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uPatchWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
		uHatchSwayWeights: { value: new Float32Array(3), type: 'vec3<f32>' },
	});
	/** The colors realms take, each a value of its own. */
	private readonly realmColors = new UniformGroup(
		Object.fromEntries(
			REALM_COLOR_UNIFORMS.map((name) => [
				name,
				{ value: new Float32Array(RGB), type: 'vec3<f32>' as const },
			]),
		),
	);
	private readonly tiles = new Set<DrawnTile>();
	/** A unit square: the sea's quad is this, scaled to the part of the page the open sea is drawn on. */
	private readonly seaQuad = new Geometry({
		attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) },
		indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
	});
	/** The sea floor's depths as a texture, shared by the sea's quad and every tile. */
	private seaSource = coarseTexture(undefined, undefined);
	private seaKey: string | undefined;
	/** The land's climate as a texture, shared by every tile. */
	private climateSource = climateTexture(undefined);
	private climateKey: string | undefined;
	/** Where the coarse fields lie over the ground. */
	private readonly frames = new UniformGroup({
		uSeaFrame: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
		uSeaQuad: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
		uClimateFrame: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
		uCoolingPerM: { value: 0, type: 'f32' },
		uColdest: { value: TEMPERATE, type: 'f32' },
	});
	/** The open sea under the tiles; absent while the scene has no sea floor. */
	private seaMesh: Mesh<Geometry, Shader> | undefined;
	/** What tiles without watercourses bind in place of theirs. */
	private readonly noRivers = riverTexture(undefined);
	/** What tiles no realm's edge comes near bind in place of theirs. */
	private readonly noRealms = realmTexture(undefined);
	/** The surface's texture: its grain, its patches and the wander of the water's bands. */
	private readonly noise = noiseTexture();

	constructor() {
		const corners = new Float32Array(CORNERS * CORNERS * 2);
		for (let row = 0; row < CORNERS; row++) {
			for (let column = 0; column < CORNERS; column++) {
				corners[(row * CORNERS + column) * 2] = column;
				corners[(row * CORNERS + column) * 2 + 1] = row;
			}
		}
		this.corners = new Buffer({ data: corners, usage: BufferUsage.VERTEX });
		this.setDetail();
	}

	/** The tilt, light and tones every tile is drawn with. */
	setLook(look: TerrainLook, cellM: number, palette: Record<ColorRole, string>): void {
		const { uniforms } = this.tones;
		uniforms.uLiftCells = look.liftPerM / cellM;
		uniforms.uLight.set([look.light.x, look.light.y, look.light.z]);
		uniforms.uSlope = look.exaggeration / (2 * cellM);
		uniforms.uTintFullM = look.tint.fullM;
		uniforms.uTintCold.set(rgb(palette[look.tint.cold]));
		uniforms.uTintHot.set(rgb(palette[look.tint.hot]));
		uniforms.uTintSteep.set([look.tint.steepest, look.tint.onSteep]);
		uniforms.uMoundCells = look.canopy.grainM / cellM;
		uniforms.uCanopyRelief = look.canopy.relief;
		const { foliage } = look.canopy;
		uniforms.uFoliage.set([
			foliage?.ragged ?? 0,
			foliage?.clumps ?? 0,
			foliage?.toneSpread ?? 0,
			foliage?.lit ?? 1,
		]);
		const { weathering } = look;
		const gullyCells = (weathering?.gullyM ?? cellM) / cellM;
		const bumpCells = (weathering?.bumpM ?? cellM) / cellM;
		uniforms.uWorn.set([weathering?.gullies ?? 0, gullyCells, weathering?.bumps ?? 0, bumpCells]);
		uniforms.uEdgeWidthCells = look.edge.widthM / cellM;
		uniforms.uDeepAtM = look.water.deepAtM;
		uniforms.uBands = look.water.bands;
		uniforms.uWanderCells = look.water.wanderM / cellM;
		uniforms.uGrainCells = look.grain.sizeM / cellM;
		uniforms.uHardness = look.hardness;
		uniforms.uCanopyDry.set(rgb(palette[look.canopy.dry]));
		uniforms.uCanopyCold.set(rgb(palette[look.canopy.cold]));
		uniforms.uCanopyHot.set(rgb(palette[look.canopy.hot]));
		uniforms.uFlatDry.set(rgb(palette[look.flat.dry]));
		uniforms.uFlatCold.set(rgb(palette[look.flat.cold]));
		uniforms.uFlatHot.set(rgb(palette[look.flat.hot]));
		const { fields, dunes } = look;
		uniforms.uFields.set([
			fields.districtM / cellM,
			fields.largestM / cellM,
			fields.lineM / cellM,
			fields.rowM / cellM,
		]);
		uniforms.uFieldsTone.set([fields.opacity, fields.coldCast, fields.hotCast, fields.rows]);
		uniforms.uFieldLeaf.set(rgb(palette[fields.leaf]));
		uniforms.uFieldGrain.set(rgb(palette[fields.grain]));
		uniforms.uFieldPlowed.set(rgb(palette[fields.plowed]));
		uniforms.uFieldLine.set(rgb(palette[fields.line]));
		uniforms.uDunesCold.set(rgb(palette[dunes.cold]));
		uniforms.uDunesHot.set(rgb(palette[dunes.hot]));
		uniforms.uDunesShape.set([dunes.lengthM / cellM, dunes.relief, dunes.wind.x, dunes.wind.y]);
		this.setInked(look.inked, cellM, palette);
		this.texture = {
			wander: look.water.wander,
			wanderCells: look.water.wanderM / cellM,
			grain: look.grain.strength,
			grainCells: look.grain.sizeM / cellM,
			moundCells: look.canopy.grainM / cellM,
			gullyCells,
			bumpCells,
		};
		this.setTexture();
		uniforms.uCoastWidthCells = look.coast.widthM / cellM;
		uniforms.uCoastLitShare = look.coast.litShare;
		uniforms.uCoastOwnShare.set([look.coast.marshShare ?? 1, look.coast.riverShare ?? 1]);
		uniforms.uPaper.set(rgb(palette.paper));
		const { ground, snow } = look;
		uniforms.uColdDry.set(rgb(palette[ground.cold.dry]));
		uniforms.uColdWet.set(rgb(palette[ground.cold.wet]));
		uniforms.uHotDry.set(rgb(palette[ground.hot.dry]));
		uniforms.uHotWet.set(rgb(palette[ground.hot.wet]));
		uniforms.uGroundAt.set([ground.coldAt, ground.coolAt, ground.warmAt, ground.hotAt]);
		uniforms.uSnowAt.set([snow.below, snow.band]);
		uniforms.uSnowShed.set([snow.steepest, snow.shed]);
		uniforms.uSnowOnTrees = snow.onTrees;
		uniforms.uIceBelow = look.ice.below;
		uniforms.uWaterShallow.set(rgb(palette[look.water.shallow]));
		uniforms.uWaterCold.set(rgb(palette[look.water.cold]));
		uniforms.uWaterHot.set(rgb(palette[look.water.hot]));
		uniforms.uWaterDeep.set(rgb(palette[look.water.deep]));
		const tone = (target: Float32Array, { color, opacity }: Tone) =>
			target.set([...rgb(palette[color]), opacity]);
		tone(uniforms.uWet, look.wet);
		tone(uniforms.uSnow, look.snow);
		tone(uniforms.uIce, look.ice);
		tone(uniforms.uTint, look.tint);
		tone(uniforms.uFlat, look.flat);
		tone(uniforms.uCanopy, look.canopy);
		tone(uniforms.uDunes, look.dunes);
		tone(uniforms.uEdge, look.edge);
		tone(uniforms.uCoast, look.coast);
		tone(uniforms.uShadow, look.shadow);
		tone(uniforms.uHighlight, look.highlight);
		const { realm } = look;
		uniforms.uRealmBand.set([realm.band, realm.bandM / cellM, realm.strip, realm.stripM / cellM]);
		tone(uniforms.uRealmLine, realm.line);
		uniforms.uRealmLineCells = realm.line.widthM / cellM;
		const shown = realm.colors.slice(0, REALM_COLORS);
		uniforms.uRealmCount = shown.length;
		for (const [index, role] of shown.entries()) {
			this.realmColors.uniforms[REALM_COLOR_UNIFORMS[index] ?? '']?.set(rgb(palette[role]));
		}
		this.realmColors.update();
		this.tones.update();
		this.liftCells = look.liftPerM / cellM;
		this.setDetail();
		for (const tile of this.tiles) this.setFolds(tile);
	}

	/** The weights of the inked surface's textures for pixels this many meters across, as \`layeredNoise\` works them out. */
	private setInkedWeights(inked: InkedLook, pixelM: number): void {
		const { uniforms } = this.tones;
		const { paint, hatch } = inked;
		const weights = (sizeM: number, layers: number) => {
			const shown = layerWeights(pixelM / sizeM, layers);
			return [shown[0] ?? 0, shown[1] ?? 0, shown[2] ?? 0];
		};
		const swingOf = (lengthM: number) => lengthM * INKED.swayOfLength;
		uniforms.uStrokeWeights.set(weights(paint.stroke.widthM, INKED.strokeLayers));
		uniforms.uStrokeSwayWeights.set(weights(swingOf(paint.stroke.lengthM), INKED.slowLayers));
		uniforms.uTurnedWeights.set(weights(paint.turned.widthM, INKED.strokeLayers));
		uniforms.uTurnedSwayWeights.set(weights(swingOf(paint.turned.lengthM), INKED.slowLayers));
		uniforms.uWaterWeights.set(weights(paint.water.widthM, INKED.strokeLayers));
		uniforms.uWaterSwayWeights.set(weights(swingOf(paint.water.lengthM), INKED.slowLayers));
		uniforms.uTurnWeights.set(weights(paint.turnPatchM, INKED.slowLayers));
		uniforms.uPatchWeights.set(weights(paint.patchM, INKED.slowLayers));
		uniforms.uHatchSwayWeights.set(
			weights(hatch.spacingM * hatch.wobbleSpacings, INKED.slowLayers),
		);
		uniforms.uWaterStrokeRate = waterStrokeRate(paint, pixelM);
	}

	private programFor(worked: boolean): GlProgram {
		const { plain, worked: withWorked } = this.inkedLook
			? this.programs.inked
			: this.programs.print;
		return worked ? withWorked : plain;
	}

	/** The inked surface's values, in cells; none where the look is not inked. */
	private setInked(
		inked: InkedLook | undefined,
		cellM: number,
		palette: Record<ColorRole, string>,
	): void {
		const { uniforms } = this.tones;
		this.inked = inked ? { look: inked, cellM } : undefined;
		if (Boolean(inked) !== this.inkedLook) {
			this.inkedLook = Boolean(inked);
			for (const { mesh, worked } of this.tiles) {
				if (mesh.shader) mesh.shader.glProgram = this.programFor(worked);
			}
			if (this.seaMesh?.shader) {
				this.seaMesh.shader.glProgram = this.inkedLook
					? this.seaPrograms.inked
					: this.seaPrograms.print;
			}
		}
		if (!inked) return;
		const cells = (meters: number) => meters / cellM;
		const { light, outline, hatch, paint } = inked;
		uniforms.uInkedLines.set([
			inked.edge.least,
			inked.edge.fadeShare,
			inked.lineOpacity,
			inked.slopeCells,
		]);
		uniforms.uLightSteps.set([light.steps[0], light.steps[1], light.litFrom, light.softness]);
		uniforms.uLightTones.set([...light.tones, light.lit]);
		uniforms.uLitSoftness = light.litSoftness;
		uniforms.uOutline.set([
			cells(outline.widthM),
			outline.window,
			cells(outline.fadeM),
			outline.fadeFrom,
		]);
		uniforms.uForestLine.set([inked.forestLine.at, cells(inked.forestLine.widthM)]);
		uniforms.uCrown.set([cells(inked.crown.widthM), inked.crown.litShare]);
		uniforms.uRealmFlat.set([inked.realmBand.strength, cells(inked.realmBand.widthM)]);
		uniforms.uHatch.set([hatch.from, hatch.opacity, hatch.softness, cells(hatch.spacingM)]);
		uniforms.uHatchAcross.set([
			hatch.across.x,
			hatch.across.y,
			hatch.crossAcross.x,
			hatch.crossAcross.y,
		]);
		uniforms.uHatchWeight.set([hatch.crossFrom, hatch.least, hatch.most, hatch.wobble]);
		uniforms.uHatchSwing = hatch.wobbleSpacings;
		uniforms.uStroke.set([
			cells(paint.stroke.lengthM),
			cells(paint.stroke.widthM),
			paint.stroke.wobble,
			0,
		]);
		uniforms.uTurnedStroke.set([
			cells(paint.turned.lengthM),
			cells(paint.turned.widthM),
			paint.turned.wobble,
			paint.turnSharpness,
		]);
		uniforms.uStrokeAlong.set([
			paint.stroke.along.x,
			paint.stroke.along.y,
			paint.turned.along.x,
			paint.turned.along.y,
		]);
		uniforms.uWaterStroke.set([
			cells(paint.water.lengthM),
			cells(paint.water.widthM),
			paint.water.wobble,
			0,
		]);
		uniforms.uWaterAlong.set([paint.water.along.x, paint.water.along.y]);
		uniforms.uPaint.set([paint.strength, paint.ragged, cells(paint.patchM), paint.warm]);
		uniforms.uPaint2.set([
			paint.cool,
			paint.waterRagged,
			paint.waterStrength,
			cells(paint.turnPatchM),
		]);
		uniforms.uPaintWarm.set(rgb(palette['paint-warm']));
		uniforms.uPaintCool.set(rgb(palette['paint-cool']));
	}

	/** Tells a tile's shader whether any of its ground can fold out of sight under this tilt. */
	private setFolds(tile: DrawnTile): void {
		tile.own.uniforms.uFolds = tile.northFallM * this.liftCells >= FOLDS_FROM ? 1 : 0;
		tile.own.update();
	}

	/**
	 * The sea floor every tile's water is toned by, and the quad that draws the open sea under
	 * them: a unit square to be placed over `over`, the part of the page the open sea is drawn
	 * on, which is the sea floor's own grid unless more is asked for. `cellM` is the size of a
	 * cell of the ground.
	 */
	setSea(
		sea: SeaField | undefined,
		cellM: number,
		over: Bounds | undefined = sea && seaBounds(sea),
	): Mesh<Geometry, Shader> | undefined {
		if (sea?.key !== this.seaKey || (sea === undefined) !== (this.seaMesh === undefined)) {
			this.seaKey = sea?.key;
			const previous = this.seaSource;
			this.seaSource = coarseTexture(sea, sea?.depths);
			for (const { mesh } of this.tiles) {
				if (mesh.shader) mesh.shader.resources.uSea = this.seaSource;
			}
			this.dropSeaMesh();
			this.seaMesh = sea
				? new Mesh({
						geometry: this.seaQuad,
						shader: new Shader({
							glProgram: this.inkedLook ? this.seaPrograms.inked : this.seaPrograms.print,
							resources: {
								uSea: this.seaSource,
								uNoise: this.noise,
								uClimate: this.climateSource,
								tones: this.tones,
								frames: this.frames,
							},
						}),
					})
				: undefined;
			previous.destroy();
		}
		if (sea && over) {
			this.frames.uniforms.uSeaFrame.set(coarseFrame(sea, cellM));
			this.frames.uniforms.uSeaQuad.set([
				over.minX / cellM,
				over.minY / cellM,
				(over.maxX - over.minX) / cellM,
				(over.maxY - over.minY) / cellM,
			]);
			this.frames.update();
		}
		return this.seaMesh;
	}

	/**
	 * Lets the open sea's quad go, and the shader that binds its textures with it: a mesh leaves
	 * its shader alive when it is destroyed, and a shader holds on to every texture it binds,
	 * so one left behind would be kept by the noise for as long as the map is open.
	 */
	private dropSeaMesh(): void {
		this.seaMesh?.shader?.destroy();
		this.seaMesh?.destroy();
		this.seaMesh = undefined;
	}

	/**
	 * How wet and how warm the land is, which every tile's ground is toned by. `cellM` is the
	 * size of a cell of the ground.
	 */
	setClimate(climate: ClimateField | undefined, cellM: number): void {
		if (climate?.key !== this.climateKey) {
			this.climateKey = climate?.key;
			const previous = this.climateSource;
			this.climateSource = climateTexture(climate);
			for (const { mesh } of this.tiles) {
				if (mesh.shader) mesh.shader.resources.uClimate = this.climateSource;
			}
			if (this.seaMesh?.shader) this.seaMesh.shader.resources.uClimate = this.climateSource;
			previous.destroy();
			// The coldest it is by the sea anywhere: a map with no ice reads no climate for its water.
			let coldest = TEMPERATE;
			if (climate) {
				coldest = Number.POSITIVE_INFINITY;
				for (const warmth of climate.warmth) if (warmth < coldest) coldest = warmth;
			}
			this.frames.uniforms.uColdest = coldest;
		}
		const { uniforms } = this.frames;
		uniforms.uCoolingPerM = climate?.coolingPerM ?? 0;
		if (climate) uniforms.uClimateFrame.set(coarseFrame(climate, cellM));
		this.frames.update();
	}

	/** Sets how wide a cell is on screen, in device pixels: tiles are drawn as finely as that calls for. */
	setCellPixels(cellPx: number): void {
		this.cellPx = cellPx;
		this.setDetail();
		this.setTexture();
	}

	/**
	 * How strongly each layer of the surface's texture shows at this magnification: the same for
	 * every pixel, so it is worked out here, once, and not in the shader.
	 */
	private setTexture(): void {
		if (this.cellPx <= 0) return;
		const pixelCells = 1 / this.cellPx;
		const { wander, wanderCells, grain, grainCells, moundCells, gullyCells, bumpCells } =
			this.texture;
		const { uniforms } = this.tones;
		const wanderPixel = pixelCells / wanderCells;
		const patchLayers = layerWeights(wanderPixel, NOISE.patchLayers);
		uniforms.uPatchLayers.set(patchLayers);
		uniforms.uWanderLayers.set(patchLayers.map((weight) => weight * wander));
		uniforms.uWanderRate = wander * layerSlope(wanderPixel, NOISE.patchLayers) * wanderPixel;
		uniforms.uGrainLayers.set(
			layerWeights(pixelCells / grainCells, NOISE.grainLayers).map((weight) => weight * grain),
		);
		uniforms.uFoliageLayers.set([
			...layerWeights(pixelCells / (moundCells * FOLIAGE.bendOfGrain), FOLIAGE.layers),
			...layerWeights(pixelCells / (moundCells * FOLIAGE.clumpOfGrain), FOLIAGE.layers),
		]);
		uniforms.uSnowLayers.set(
			layerWeights(pixelCells / (moundCells * SNOWED.clumpOfGrain), FOLIAGE.layers),
		);
		uniforms.uGullyWeights.set(gullyWeights(gullyCells, pixelCells));
		uniforms.uWornLayers.set([
			...layerWeights(pixelCells / bumpCells, WORN.layers),
			...layerWeights(pixelCells / (gullyCells * WORN.patchOfSize), 1),
		]);
		if (this.inked) this.setInkedWeights(this.inked.look, pixelCells * this.inked.cellM);
		this.tones.update();
	}

	/**
	 * Detail goes by doublings of the magnification. Within one, ground is held to the leave at
	 * the widest a cell is drawn there, so it holds across all of it.
	 */
	private setDetail(): void {
		const narrowestDrawn = FINEST_TRIANGLE_PX / 2;
		const doubling = Math.floor(Math.log2(this.cellPx / narrowestDrawn));
		const finest = STRIDES[Math.min(STRIDES.length - 1, Math.max(0, -doubling))] ?? 1;
		const widestCellPx = narrowestDrawn * 2 ** (doubling + 1);
		const liftPx = this.liftCells * widestCellPx;
		this.detail = {
			key: `${doubling}:${this.liftCells}`,
			// Seen from straight above nothing is lifted, and any triangles draw the same.
			withinM: liftPx > 0 ? DRAWN_WITHIN_PX / liftPx : Number.POSITIVE_INFINITY,
			finest,
		};
	}

	private geometryFor(relief: TileRelief): Geometry {
		return new Geometry({
			attributes: { aPosition: this.corners },
			indexBuffer: meshIndices(relief, this.detail.withinM, this.detail.finest),
		});
	}

	/** Gives a tile the triangles the current detail calls for, building them if it has none yet. */
	private refine(tile: DrawnTile): void {
		const { key } = this.detail;
		if (tile.detail === key) return;
		let geometry = tile.geometries.get(key);
		if (!geometry) {
			geometry = this.geometryFor(tile.relief);
			tile.geometries.set(key, geometry);
		}
		tile.mesh.geometry = geometry;
		tile.detail = key;
		for (const [kept, old] of tile.geometries) {
			if (tile.geometries.size <= DETAILS_KEPT) break;
			if (kept === key) continue;
			tile.geometries.delete(kept);
			releaseTriangles(old);
		}
	}

	/**
	 * A tile as a mesh in cell units, its origin at the tile's north-west corner. `refine` gives
	 * it the triangles the magnification now calls for: worth calling only while it is in view.
	 */
	draw(item: SurfaceItem): {
		mesh: Mesh<Geometry, Shader>;
		refine: () => void;
		release: () => void;
	} {
		// A channel the tile has nothing for stays as it was made: all zeros.
		const ground = new Uint16Array(S * S * GROUND_CHANNELS);
		fillChannel(ground, GROUND.heights, item.heights);
		fillChannel(ground, GROUND.inland, item.inland);
		if (item.canopy) fillChannel(ground, GROUND.canopy, item.canopy);
		if (item.flat) fillChannel(ground, GROUND.flat, item.flat);
		const source = new BufferImageSource({
			resource: ground,
			width: S,
			height: S,
			format: 'rgba16float',
			// The four channels are data, not a color: nothing may be multiplied by the last.
			alphaMode: 'no-premultiply-alpha',
			scaleMode: 'linear',
			addressMode: 'clamp-to-edge',
		});
		const rivers = item.rivers ? riverTexture(item.rivers) : undefined;
		const realms = item.realms ? realmTexture(item.realms) : undefined;
		const own = new UniformGroup({
			uTileCell: { value: new Float32Array([item.ti * T, item.tj * T]), type: 'vec2<f32>' },
			uHasRivers: { value: rivers ? 1 : 0, type: 'f32' },
			uHasRealms: { value: realms ? 1 : 0, type: 'f32' },
			uFolds: { value: 0, type: 'f32' },
		});
		const worked = isWorked(item);
		const shader = new Shader({
			glProgram: this.programFor(worked),
			resources: {
				uGround: source,
				uSea: this.seaSource,
				uClimate: this.climateSource,
				uRivers: rivers ?? this.noRivers,
				uRealms: realms ?? this.noRealms,
				uNoise: this.noise,
				tones: this.tones,
				realmColors: this.realmColors,
				frames: this.frames,
				tile: own,
			},
		});
		let northFallM = 0;
		for (let k = S; k < S * S; k++) {
			northFallM = Math.max(northFallM, (item.heights[k] ?? 0) - (item.heights[k - S] ?? 0));
		}
		const relief = tileRelief(item.heights);
		const geometry = this.geometryFor(relief);
		const mesh = new Mesh({ geometry, shader });
		const tile: DrawnTile = {
			mesh,
			relief,
			detail: this.detail.key,
			geometries: new Map([[this.detail.key, geometry]]),
			northFallM,
			worked,
			own,
		};
		this.setFolds(tile);
		this.tiles.add(tile);
		return {
			mesh,
			refine: () => this.refine(tile),
			release: () => {
				this.tiles.delete(tile);
				mesh.destroy();
				for (const built of tile.geometries.values()) releaseTriangles(built);
				shader.destroy();
				source.destroy();
				rivers?.destroy();
				realms?.destroy();
			},
		};
	}

	destroy(): void {
		this.corners.destroy();
		this.dropSeaMesh();
		this.seaQuad.destroy(true);
		this.seaSource.destroy();
		this.climateSource.destroy();
		this.noRivers.destroy();
		this.noRealms.destroy();
		this.noise.destroy();
		for (const program of [
			...Object.values(this.programs).flatMap((made) => Object.values(made)),
			...Object.values(this.seaPrograms),
		]) {
			program.destroy();
		}
	}
}
