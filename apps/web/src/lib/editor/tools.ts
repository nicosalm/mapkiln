import BrushIcon from '@lucide/svelte/icons/brush';
import EraserIcon from '@lucide/svelte/icons/eraser';
import HandIcon from '@lucide/svelte/icons/hand';
import RulerIcon from '@lucide/svelte/icons/ruler';
import type { SurfaceValue } from '@map/engine';
import type { Component } from 'svelte';

export type ToolId = 'land' | 'water' | 'pan' | 'measure';

export interface ToolDef {
	id: ToolId;
	label: string;
	hint: string;
	shortcut: string;
	icon: Component;
	paints?: SurfaceValue;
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
		paints: 'land',
	},
	{
		id: 'water',
		label: 'Water',
		hint: 'Paint water to carve coasts and lakes.',
		shortcut: 'e',
		icon: EraserIcon,
		paints: 'water',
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
