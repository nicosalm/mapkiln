import BrushIcon from '@lucide/svelte/icons/brush';
import DropletIcon from '@lucide/svelte/icons/droplet';
import HandIcon from '@lucide/svelte/icons/hand';
import MountainIcon from '@lucide/svelte/icons/mountain';
import RulerIcon from '@lucide/svelte/icons/ruler';
import TreesIcon from '@lucide/svelte/icons/trees';
import type { AreaLayerId, SurfaceValue } from '@map/engine';
import type { Component } from 'svelte';

export type ToolId = 'land' | 'water' | 'relief' | 'cover' | 'pan' | 'measure';

/** What a painting tool paints: a fixed surface value, or the class chosen for an area layer. */
export type ToolPaint = { layer: 'surface'; value: SurfaceValue } | { layer: AreaLayerId };

export interface ToolDef {
	id: ToolId;
	label: string;
	hint: string;
	shortcut: string;
	icon: Component;
	paints?: ToolPaint;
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
		paints: { layer: 'surface', value: 'land' },
	},
	{
		id: 'water',
		label: 'Water',
		hint: 'Paint water to carve coasts and lakes.',
		shortcut: 'e',
		icon: DropletIcon,
		paints: { layer: 'surface', value: 'water' },
	},
	{
		id: 'relief',
		label: 'Relief',
		hint: 'Paint mountains and other high ground on land. Choose Clear to remove it.',
		shortcut: 't',
		icon: MountainIcon,
		paints: { layer: 'relief' },
	},
	{
		id: 'cover',
		label: 'Cover',
		hint: 'Paint forests and other ground cover on land. Choose Clear to remove it.',
		shortcut: 'f',
		icon: TreesIcon,
		paints: { layer: 'cover' },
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
