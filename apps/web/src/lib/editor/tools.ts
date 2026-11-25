import BrushIcon from '@lucide/svelte/icons/brush';
import DropletIcon from '@lucide/svelte/icons/droplet';
import HandIcon from '@lucide/svelte/icons/hand';
import MountainIcon from '@lucide/svelte/icons/mountain';
import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
import RulerIcon from '@lucide/svelte/icons/ruler';
import TreesIcon from '@lucide/svelte/icons/trees';
import type { AreaLayerId, SurfaceValue } from '@map/engine';
import type { Component } from 'svelte';
import type { StageId } from './stages';

export type ToolId = 'land' | 'water' | 'relief' | 'cover' | 'select' | 'pan' | 'measure';

/** What a painting tool paints: a fixed surface value, or the class chosen for an area layer. */
export type ToolPaint = { layer: 'surface'; value: SurfaceValue } | { layer: AreaLayerId };

export interface ToolDef {
	id: ToolId;
	label: string;
	hint: string;
	shortcut: string;
	icon: Component;
	/** The stage the tool belongs to (PLAN D67); a tool with none is at hand in every stage. */
	stage?: StageId;
	paints?: ToolPaint;
	/** Pointing names things: a click picks what is under it. */
	points?: boolean;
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
		stage: 'terrain',
		paints: { layer: 'surface', value: 'land' },
	},
	{
		id: 'water',
		label: 'Water',
		hint: 'Paint water to carve coasts and lakes.',
		shortcut: 'e',
		icon: DropletIcon,
		stage: 'terrain',
		paints: { layer: 'surface', value: 'water' },
	},
	{
		id: 'relief',
		label: 'Relief',
		hint: 'Paint mountains and other high ground on land. Choose Clear to remove it.',
		shortcut: 't',
		icon: MountainIcon,
		stage: 'terrain',
		paints: { layer: 'relief' },
	},
	{
		id: 'cover',
		label: 'Cover',
		hint: 'Paint forests and other ground cover on land. Choose Clear to remove it.',
		shortcut: 'f',
		icon: TreesIcon,
		stage: 'terrain',
		paints: { layer: 'cover' },
	},
	{
		id: 'select',
		label: 'Select',
		hint: 'Click a land, a sea, a lake, a range, a forest or a river to name it. Click a name to change it.',
		shortcut: 'v',
		icon: MousePointer2Icon,
		stage: 'places',
		points: true,
	},
	{
		id: 'pan',
		label: 'Pan',
		hint: 'Drag to move around. Hold Space for a moment.',
		shortcut: 'h',
		icon: HandIcon,
	},
	{
		id: 'measure',
		label: 'Measure',
		hint: 'Drag to measure a distance. Hold Shift to keep the line straight.',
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
