import BrushIcon from '@lucide/svelte/icons/brush';
import CircleDotIcon from '@lucide/svelte/icons/circle-dot';
import DropletIcon from '@lucide/svelte/icons/droplet';
import FlagIcon from '@lucide/svelte/icons/flag';
import HandIcon from '@lucide/svelte/icons/hand';
import LandPlotIcon from '@lucide/svelte/icons/land-plot';
import MountainIcon from '@lucide/svelte/icons/mountain';
import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
import RouteIcon from '@lucide/svelte/icons/route';
import RulerIcon from '@lucide/svelte/icons/ruler';
import TreesIcon from '@lucide/svelte/icons/trees';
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
	| 'select'
	| 'zone'
	| 'polity'
	| 'point'
	| 'route'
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
export type ZoneMode = 'new' | 'add' | 'erase';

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
		hint: 'Paint a new area, and name it when the stroke is let go.',
		reshapes: false,
	},
	{ id: 'add', label: 'Add', hint: 'Paint more ground into the selected area.', reshapes: true },
	{
		id: 'erase',
		label: 'Erase',
		hint: 'Take ground away from the selected area.',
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
		hint: 'Paint the land of a new {noun}, and name it when the stroke is let go.',
		needsSelected: false,
	},
	{
		id: 'add',
		label: 'Add',
		hint: 'Paint more land for the selected {noun}. It is taken from whoever holds it.',
		needsSelected: true,
	},
	{
		id: 'clear',
		label: 'Clear',
		hint: 'Paint land that no {noun} holds.',
		needsSelected: false,
	},
];

/** What a pack calls the things a tool paints: the tool is named by it. */
export interface ToolNaming {
	label: string;
	noun: string;
}

export interface ToolDef {
	id: ToolId;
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
	/**
	 * A stroke of the brush draws a line of the class chosen: a route, which finds its way inside
	 * the band the brush takes.
	 */
	draws?: boolean;
	/** Dragging measures a distance instead of painting or panning. */
	measures?: boolean;
}

export const TOOLS: readonly ToolDef[] = [
	{
		id: 'land',
		label: 'Land',
		hint: 'Paint land. Draw a closed outline to fill it.',
		shortcut: 'b',
		icon: BrushIcon,
		stages: ['terrain'],
		paints: { layer: 'surface', value: 'land' },
	},
	{
		id: 'water',
		label: 'Water',
		hint: 'Paint water to carve coasts and lakes.',
		shortcut: 'e',
		icon: DropletIcon,
		stages: ['terrain'],
		paints: { layer: 'surface', value: 'water' },
	},
	{
		id: 'relief',
		label: 'Relief',
		hint: 'Paint mountains and other high ground on land. Choose Clear to remove it.',
		shortcut: 't',
		icon: MountainIcon,
		stages: ['terrain'],
		paints: { layer: 'relief' },
		options: 'Relief to paint',
	},
	{
		id: 'cover',
		label: 'Cover',
		hint: 'Paint forests and other ground cover on land. Choose Clear to remove it.',
		shortcut: 'f',
		icon: TreesIcon,
		stages: ['terrain'],
		paints: { layer: 'cover' },
		options: 'Cover to paint',
	},
	{
		id: 'select',
		label: 'Select',
		hint: 'Click a land, a sea, a lake, a range, a forest or a river to name it. Click a name to change it.',
		shortcut: 'v',
		icon: MousePointer2Icon,
		stages: ['places', 'view'],
		hintIn: { view: 'Click a name, or what it names, to select it. Drag to move around.' },
		points: true,
	},
	{
		id: 'zone',
		label: 'Area',
		hint: 'Paint an area of your own and name it. It may lie over anything, and changes nothing under it.',
		named: (content) => content.zones[0],
		shortcut: 'a',
		icon: LandPlotIcon,
		stages: ['places'],
		paints: { layer: 'zone' },
		options: 'What a stroke does',
	},
	{
		id: 'polity',
		label: 'Realm',
		hint: 'Paint the land a {noun} holds, and name it. Its borders keep to the rivers they are painted along.',
		named: (content) => content.polities[0],
		shortcut: 'r',
		icon: FlagIcon,
		stages: ['places'],
		paints: { layer: 'polity' },
		options: 'What a stroke does',
	},
	{
		id: 'point',
		label: 'Settlement',
		hint: `Click to put a {noun} on the map, and name it. Near a river or a shore it stands on it, and goes where that goes: hold ${keyCap('Alt')} to put it exactly where you click. Drag one to move it.`,
		named: ({ points }) => (points.classes.length > 0 ? points : undefined),
		shortcut: 's',
		icon: CircleDotIcon,
		stages: ['places'],
		places: true,
		options: 'What to put on the map',
	},
	{
		id: 'route',
		label: 'Road',
		hint: `Drag roughly along the way a {noun} should take. It finds the easiest way inside the band you draw, round high ground and over rivers by bridges. Begun or let go on a settlement or another {noun}, it joins that and goes where that goes: hold ${keyCap('Alt')} to leave that end free.`,
		named: ({ routes }) => (routes.classes.length > 0 ? routes : undefined),
		shortcut: 'd',
		icon: RouteIcon,
		stages: ['places'],
		draws: true,
		options: 'What to draw',
	},
	{
		id: 'pan',
		label: 'Pan',
		hint: `Drag to move around. Hold ${keyCap('Space')} for a moment.`,
		shortcut: 'h',
		icon: HandIcon,
	},
	{
		id: 'measure',
		label: 'Measure',
		hint: `Drag to measure a distance. Hold ${keyCap('Shift')} to keep the line straight.`,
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

/**
 * The tools a stage shows: its own, then those at hand in every stage. Given a world's content
 * pack, only those the pack has anything for: a tool a pack would name, and names nothing for,
 * is no tool in that world.
 */
export function toolsOf(stage: StageId, content?: ContentPack): ToolDef[] {
	return TOOLS.filter(
		(tool) =>
			(!tool.stages || tool.stages.includes(stage)) &&
			(!content || !tool.named || tool.named(content) !== undefined),
	);
}

const NOUN = '{noun}';

/** Words with what a pack calls a thing where they leave room for it. */
export function withNoun(words: string, noun: string): string {
	return words.replaceAll(NOUN, noun);
}

/** What a tool is called in a world: by its content pack where the pack names it. */
export function toolLabel(tool: ToolDef, content: ContentPack): string {
	return tool.named?.(content)?.label ?? tool.label;
}

/** What the things a tool paints are called in a world, in a sentence. */
export function toolNoun(tool: ToolDef, content: ContentPack): string {
	return tool.named?.(content)?.noun ?? tool.label.toLowerCase();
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
	return tool.points === true || tool.places === true || tool.draws === true;
}

/** Whether a tool works with the brush: its size is then chosen in the toolbar, and shown at the pointer. */
export function toolBrushes(tool: ToolDef): boolean {
	return tool.paints !== undefined || tool.draws === true;
}

const FINEST_PAINT =
	'Finest detail the map holds at this zoom. Zoom out to paint with a smaller brush.';
const FINEST_DRAWN =
	'The least room a {noun} needs to find its way at this zoom. Zoom out to draw with a smaller brush.';

/** Why a tool's brush goes no smaller, where the map and not the brush sets the limit. */
export function finestBrushReason(tool: ToolDef, content: ContentPack): string {
	return tool.draws ? withNoun(FINEST_DRAWN, toolNoun(tool, content)) : FINEST_PAINT;
}

/** Whether a stage has a tool that points at what is named: its selection is then drawn. */
export function stagePoints(stage: StageId): boolean {
	return toolsOf(stage).some((tool) => tool.points === true);
}
