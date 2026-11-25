// The editor's stages (PLAN D67). Shaping a world and naming what is on it are different
// work, done one after the other: each stage shows its own tools and its own panel, on the
// same canvas. A stage locks nothing out: choosing a tool of the other stage goes there.
import type { Editor } from './editor.svelte';
import type { ToolId } from './tools';

export type StageId = 'terrain' | 'places';

export interface StageDef {
	id: StageId;
	label: string;
	hint: string;
	/** The tool the stage opens with, until another of its tools has been used. */
	tool: ToolId;
	/** What in the stage waits to be seen to, counted on its switch. */
	waiting?: { count(editor: Editor): number; what: string };
}

export const STAGES: readonly StageDef[] = [
	{
		id: 'terrain',
		label: 'Terrain',
		hint: 'Shape the land: paint land and water, relief and cover, and tune the world.',
		tool: 'land',
	},
	{
		id: 'places',
		label: 'Places',
		hint: 'Name what is on the map.',
		tool: 'select',
		waiting: { count: (editor) => editor.unplaced.length, what: 'unplaced' },
	},
];

export function stageById(id: StageId): StageDef {
	const stage = STAGES.find((candidate) => candidate.id === id);
	if (!stage) throw new Error(`Unknown stage: ${id}`);
	return stage;
}
