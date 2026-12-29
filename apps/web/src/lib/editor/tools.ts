import BrushIcon from '@lucide/svelte/icons/brush';
import ChessKnightIcon from '@lucide/svelte/icons/chess-knight';
import CircleDotIcon from '@lucide/svelte/icons/circle-dot';
import DropletIcon from '@lucide/svelte/icons/droplet';
import FlagIcon from '@lucide/svelte/icons/flag';
import HandIcon from '@lucide/svelte/icons/hand';
import MountainIcon from '@lucide/svelte/icons/mountain';
import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
import PentagonIcon from '@lucide/svelte/icons/pentagon';
import RouteIcon from '@lucide/svelte/icons/route';
import RulerIcon from '@lucide/svelte/icons/ruler';
import TreesIcon from '@lucide/svelte/icons/trees';
import TriangleIcon from '@lucide/svelte/icons/triangle';
import type { AreaLayerId, PaintedType, SurfaceValue } from '@map/engine';
import type { ContentPack } from '@map/packs';
import type { Component } from 'svelte';
import { keyCap } from './shortcuts';
import type { StageId } from './stages';

export type ToolId =
	| 'land'
	| 'water'
	| 'relief'
	| 'cover'
	| 'peak'
	| 'select'
	| 'zone'
	| 'polity'
	| 'point'
	| 'route'
	| 'piece'
	| 'pan'
	| 'measure';

/**
 * What a painting tool paints: a fixed surface value, the class chosen for an area layer, the
 * ground of a zone (PLAN D73), or the land a polity holds (PLAN D74).
 */
export type ToolPaint =
	| { layer: 'surface'; value: SurfaceValue }
	| { layer: AreaLayerId }
	| { layer: PaintedType };

/** What a stroke of the zone tool does: makes a zone, or reshapes the one selected. */
export type ZoneMode = 'new' | 'add' | 'clear';

export interface ZoneModeDef {
	id: ZoneMode;
	label: string;
	hint: string;
	/** Whether the mode works on the zone that is selected, and so needs one. */
	reshapes: boolean;
}

export const ZONE_MODES: readonly ZoneModeDef[] = [
	{
		id: 'new',
		label: 'New',
		hint: 'Paint a new area and name it.',
		reshapes: false,
	},
	{ id: 'add', label: 'Extend', hint: 'Paint to make the selected area larger.', reshapes: true },
	{
		id: 'clear',
		label: 'Erase',
		hint: 'Erase part of the selected area.',
		reshapes: true,
	},
];

/** What a stroke of the polity tool does: founds a polity, gives land to the one selected, or to no one. */
export type PolityMode = 'new' | 'add' | 'clear';

export interface PolityModeDef {
	id: PolityMode;
	label: string;
	/** What the mode does, with `{noun}` where the pack says what a polity is called. */
	hint: string;
	/** Whether the mode works on the polity that is selected, and so needs one. */
	needsSelected: boolean;
}

export const POLITY_MODES: readonly PolityModeDef[] = [
	{
		id: 'new',
		label: 'New',
		hint: 'Paint a new {noun} and name it.',
		needsSelected: false,
	},
	{
		id: 'add',
		label: 'Extend',
		hint: 'Paint more land for the selected {noun}, including land that belongs to another.',
		needsSelected: true,
	},
	{
		id: 'clear',
		label: 'Erase',
		hint: 'Erase part of any {noun}.',
		needsSelected: false,
	},
];

/** What a pack calls the things a tool paints: the tool is named by it. */
export interface ToolNaming {
	label: string;
	noun: string;
}

/** What a tool is for, which it stands with in the toolbar: choosing what is there, making something, or getting about. */
export type ToolGroup = 'point' | 'make' | 'hand';

export interface ToolDef {
	id: ToolId;
	group: ToolGroup;
	/** What the tool is called; for one a pack names (see `named`), what it is called without. */
	label: string;
	/**
	 * What the tool does, with `{noun}` where a pack says what the things it paints are called
	 * and each key it names given by `keyCap`.
	 */
	hint: string;
	/**
	 * What the world's content pack calls the things the tool paints, for a tool the pack names
	 * (PLAN D74: no genre in the app's own words). A pack with nothing for it has no such tool.
	 */
	named?: (content: ContentPack) => ToolNaming | undefined;
	shortcut: string;
	icon: Component;
	/**
	 * The stages the tool belongs to (PLAN D67), the first being the one its key goes to from
	 * elsewhere; a tool with none is at hand in every stage.
	 */
	stages?: readonly StageId[];
	/** What the tool does in a stage where that is not what `hint` says. */
	hintIn?: Partial<Record<StageId, string>>;
	paints?: ToolPaint;
	/** What its options bar is called, for a painting tool with choices to make. */
	options?: string;
	/** Pointing names things: a click picks what is under it. */
	points?: boolean;
	/** A click puts a point feature on the map, of the class chosen: a settlement, a site. */
	places?: boolean;
	/** A click stands a piece of the class chosen on the map, and a drag carries one. */
	stands?: boolean;
	/**
	 * A stroke of the brush draws a line of the class chosen: a route, which finds its way inside
	 * the band the brush takes.
	 */
	draws?: boolean;
	/** Dragging measures a distance instead of painting or panning. */
	measures?: boolean;
	/** Pointing finds peaks: a click selects the one under it, and a drag moves it. */
	peaks?: boolean;
}

export const TOOLS: readonly ToolDef[] = [
	{
		id: 'land',
		group: 'make',
		label: 'Land',
		hint: 'Paint land. Close a shape, and it will be filled automatically.',
		shortcut: 'b',
		icon: BrushIcon,
		stages: ['terrain'],
		paints: { layer: 'surface', value: 'land' },
	},
	{
		id: 'water',
		group: 'make',
		label: 'Water',
		hint: 'Paint water to carve coasts and lakes.',
		shortcut: 'e',
		icon: DropletIcon,
		stages: ['terrain'],
		paints: { layer: 'surface', value: 'water' },
	},
	{
		id: 'relief',
		group: 'make',
		label: 'Relief',
		hint: 'Paint mountains, hills and other landforms.',
		shortcut: 't',
		icon: MountainIcon,
		stages: ['terrain'],
		paints: { layer: 'relief' },
		options: 'Relief to paint',
	},
	{
		id: 'cover',
		group: 'make',
		label: 'Cover',
		hint: 'Paint forests, farmland and other land cover.',
		shortcut: 'f',
		icon: TreesIcon,
		stages: ['terrain'],
		paints: { layer: 'cover' },
		options: 'Cover to paint',
	},
	{
		id: 'peak',
		group: 'make',
		label: 'Peak',
		hint: 'Click a peak to select it. Drag it to move it.',
		shortcut: 'p',
		icon: TriangleIcon,
		stages: ['terrain'],
		peaks: true,
	},
	{
		id: 'select',
		group: 'point',
		label: 'Select',
		hint: 'Click to select something, or to name it. Drag a settlement, a name or a piece to move it.',
		shortcut: 'v',
		icon: MousePointer2Icon,
		stages: ['places', 'view'],
		hintIn: { view: 'Click to select. Drag to pan.' },
		points: true,
	},
	{
		id: 'point',
		group: 'make',
		label: 'Settlement',
		hint: `Click to place a {noun}. It moves to a nearby river or coast. Hold ${keyCap('Alt')} to place it exactly where you click.`,
		named: ({ points }) => (points.classes.length > 0 ? points : undefined),
		shortcut: 's',
		icon: CircleDotIcon,
		stages: ['places'],
		places: true,
		options: 'What to put on the map',
	},
	{
		id: 'route',
		group: 'make',
		label: 'Route',
		hint: `Drag along the way the {noun} should go. Hold ${keyCap('Alt')} to keep it from joining settlements or other routes.`,
		named: ({ routes }) => (routes.classes.length > 0 ? routes : undefined),
		shortcut: 'd',
		icon: RouteIcon,
		stages: ['places'],
		draws: true,
		options: 'What to draw',
	},
	{
		id: 'polity',
		group: 'make',
		label: 'Realm',
		hint: 'Paint a {noun} and name it.',
		named: (content) => content.polities[0],
		shortcut: 'r',
		icon: FlagIcon,
		stages: ['places'],
		paints: { layer: 'polity' },
		options: 'What a stroke does',
	},
	{
		id: 'zone',
		group: 'make',
		label: 'Area',
		hint: 'Paint an area anywhere on the map and name it.',
		named: (content) => content.zones[0],
		shortcut: 'a',
		icon: PentagonIcon,
		stages: ['places'],
		paints: { layer: 'zone' },
		options: 'What a stroke does',
	},
	{
		id: 'piece',
		group: 'make',
		label: 'Piece',
		hint: 'Click to place a {noun}. Drag one to move it.',
		named: ({ pieces }) => (pieces.classes.length > 0 ? pieces : undefined),
		shortcut: 'c',
		icon: ChessKnightIcon,
		stages: ['places'],
		stands: true,
		options: 'Which piece to place',
	},
	{
		id: 'pan',
		group: 'hand',
		label: 'Pan',
		hint: `Drag to pan, or hold ${keyCap('Space')}.`,
		shortcut: 'h',
		icon: HandIcon,
	},
	{
		id: 'measure',
		group: 'hand',
		label: 'Measure',
		hint: `Drag to measure a distance. Hold ${keyCap('Shift')} to keep the line horizontal, vertical or diagonal.`,
		shortcut: 'm',
		icon: RulerIcon,
		measures: true,
	},
];

export function toolById(id: ToolId): ToolDef {
	const tool = TOOLS.find((candidate) => candidate.id === id);
	if (!tool) throw new Error(`Unknown tool: ${id}`);
	return tool;
}

/** Whether a world's content pack has anything for a tool: one the pack names is left out where it names nothing. */
export function inPack(tool: ToolDef, content?: ContentPack): boolean {
	return !content || !tool.named || tool.named(content) !== undefined;
}

/**
 * The tools a stage shows: its own, then those at hand in every stage. Given a world's content
 * pack, only those the pack has anything for: a tool a pack would name, and names nothing for,
 * is no tool in that world.
 */
export function toolsOf(stage: StageId, content?: ContentPack): ToolDef[] {
	return TOOLS.filter(
		(tool) => (!tool.stages || tool.stages.includes(stage)) && inPack(tool, content),
	);
}

/** Tools of more than one stage as they stand in a toolbar: a run of each stage's, in the order they come. */
export function stageRuns(tools: readonly ToolDef[]): ToolDef[][] {
	return runsBy(tools, ({ stages }) => stages?.[0]);
}

/** Tools as they stand in the toolbar: a run of each group that has any, in the order they come. */
export function toolRuns(tools: readonly ToolDef[]): ToolDef[][] {
	return runsBy(tools, ({ group }) => group);
}

function runsBy(tools: readonly ToolDef[], keyOf: (tool: ToolDef) => unknown): ToolDef[][] {
	const runs = new Map<unknown, ToolDef[]>();
	for (const tool of tools) {
		const key = keyOf(tool);
		runs.set(key, [...(runs.get(key) ?? []), tool]);
	}
	return [...runs.values()];
}

const NOUN = '{noun}';

/** Words with what a pack calls a thing where they leave room for it. */
export function withNoun(words: string, noun: string): string {
	return words.replaceAll(NOUN, noun);
}

/** What a tool is called in a world: by its content pack where the pack names it. */
export function toolLabel(tool: ToolDef, content?: ContentPack): string {
	return (content && tool.named?.(content)?.label) ?? tool.label;
}

/** What the things a tool paints are called in a world, in a sentence. */
export function toolNoun(tool: ToolDef, content?: ContentPack): string {
	return (content && tool.named?.(content)?.noun) ?? tool.label.toLowerCase();
}

/** What a tool does in a stage, as its tooltip says it. */
export function toolHint(tool: ToolDef, stage: StageId, content?: ContentPack): string {
	const hint = tool.hintIn?.[stage] ?? tool.hint;
	return content ? withNoun(hint, toolNoun(tool, content)) : hint;
}

/** The tool that paints a kind of thing painted for its name. */
export function toolPainting(type: PaintedType): ToolDef | undefined {
	return TOOLS.find((tool) => tool.paints?.layer === type);
}

/** Whether a tool aims at a point of the map: it acts there, so the keyboard's pointer serves it. */
export function toolAims(tool: ToolDef): boolean {
	return [tool.points, tool.places, tool.stands, tool.draws, tool.peaks].includes(true);
}

/** Whether the keyboard's pointer serves a tool: it aims at a point, or measures from one to another. */
export function toolTakesKeys(tool: ToolDef): boolean {
	return toolAims(tool) || tool.measures === true;
}

/** Whether a tool works with the brush: its size is then chosen in the toolbar, and shown at the pointer. */
export function toolBrushes(tool: ToolDef): boolean {
	return tool.paints !== undefined || tool.draws === true;
}

const FINEST_PAINT = 'This is the finest brush the map can draw.';
const FINEST_DRAWN = 'This is the finest brush for a {noun}.';

/** Why a tool's brush goes no smaller, where the map and not the brush sets the limit. */
export function finestBrushReason(tool: ToolDef, content?: ContentPack): string {
	return tool.draws ? withNoun(FINEST_DRAWN, toolNoun(tool, content)) : FINEST_PAINT;
}

/** Whether a stage has a tool that points at what is named: its selection is then drawn. */
export function stagePoints(stage: StageId): boolean {
	return toolsOf(stage).some((tool) => tool.points === true);
}
