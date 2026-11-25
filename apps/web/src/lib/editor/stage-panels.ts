// Each stage has a side panel of its own (PLAN D67): the world's settings while the land is
// shaped, the outline of what is named while it is named. One button in the header opens the
// panel of the stage in use.
import ListTreeIcon from '@lucide/svelte/icons/list-tree';
import SlidersHorizontalIcon from '@lucide/svelte/icons/sliders-horizontal';
import type { Component } from 'svelte';
import type { Editor } from './editor.svelte';
import OutlinePanel from './outline-panel.svelte';
import type { StageId } from './stages';
import WorldSettings from './world-settings.svelte';

export interface StagePanel {
	label: string;
	icon: Component;
	component: Component<{ editor: Editor }>;
	isOpen(editor: Editor): boolean;
	setOpen(editor: Editor, open: boolean): void;
}

export const STAGE_PANELS: Record<StageId, StagePanel> = {
	terrain: {
		label: 'World settings',
		icon: SlidersHorizontalIcon,
		component: WorldSettings,
		isOpen: (editor) => editor.settingsOpen,
		setOpen: (editor, open) => {
			editor.settingsOpen = open;
		},
	},
	places: {
		label: 'Outline',
		icon: ListTreeIcon,
		component: OutlinePanel,
		isOpen: (editor) => editor.outlineOpen,
		setOpen: (editor, open) => {
			editor.outlineOpen = open;
		},
	},
};
