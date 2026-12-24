// The editor's stages (PLAN D67, D71). Shaping a world, naming what is on it and looking at it
// are different work: each stage shows its own tools and its own panel, on the same canvas.
// The stages that change the world lock nothing out: choosing a tool of another goes there.
// The stage that only views it holds: nothing done in it changes the world, and no tool's key
// leaves it.
import type { Editor } from './editor.svelte';
import type { ToolId } from './tools';

export type StageId = 'terrain' | 'places' | 'view';

export interface StageDef {
	id: StageId;
	label: string;
	hint: string;
	/** The tool the stage opens with, until another of its tools has been used. */
	tool: ToolId;
	/** Its key: Shift with its number, the number alone choosing a tool's option. */
	shortcut: string;
	/** Its panel is the outline of what is named, which Details open beside; without, the world's settings. */
	outline?: true;
	/** A stage for looking at the world: nothing done in it changes the world. */
	viewOnly?: true;
	/** What in the stage waits to be seen to, counted on its switch. */
	waiting?: { count(editor: Editor): number; what: string };
}

export const STAGES: readonly StageDef[] = [
	{
		id: 'terrain',
		label: 'Terrain',
		hint: 'Shape land, water, relief and cover.',
		tool: 'land',
		shortcut: 'Shift+Digit1',
	},
	{
		id: 'places',
		label: 'Places',
		hint: 'Name things, and add settlements, routes, areas, realms and pieces.',
		tool: 'select',
		shortcut: 'Shift+Digit2',
		outline: true,
		waiting: { count: (editor) => editor.unplaced.length, what: 'unplaced' },
	},
	{
		id: 'view',
		label: 'View',
		hint: 'Look around without changing anything.',
		tool: 'select',
		shortcut: 'Shift+Digit3',
		outline: true,
		viewOnly: true,
	},
];

export function stageById(id: StageId): StageDef {
	const stage = STAGES.find((candidate) => candidate.id === id);
	if (!stage) throw new Error(`Unknown stage: ${id}`);
	return stage;
}
