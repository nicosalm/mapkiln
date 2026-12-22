// Each stage has a side panel (PLAN D67): the world's settings while the land is shaped, the
// outline of what is named while it is named and while the map is only viewed. One button in
// the header opens the panel of the stage in use.
import ListTreeIcon from '@lucide/svelte/icons/list-tree';
import SlidersHorizontalIcon from '@lucide/svelte/icons/sliders-horizontal';
import type { Component } from 'svelte';
import type { Editor } from './editor.svelte';
import OutlinePanel from './outline-panel.svelte';
import { type StageId, stageById } from './stages';
import WorldSettings from './world-settings.svelte';

export interface StagePanel {
	label: string;
	/** What its button in the bar reads, where that is shorter than its name: the icon beside it says the rest. */
	short?: string;
	icon: Component;
	component: Component<{ editor: Editor }>;
	isOpen(editor: Editor): boolean;
	setOpen(editor: Editor, open: boolean): void;
}

const WORLD_SETTINGS_PANEL: StagePanel = {
	label: 'World settings',
	short: 'World',
	icon: SlidersHorizontalIcon,
	component: WorldSettings,
	isOpen: (editor) => editor.settingsOpen,
	setOpen: (editor, open) => {
		editor.settingsOpen = open;
	},
};

const OUTLINE_PANEL: StagePanel = {
	label: 'Outline',
	icon: ListTreeIcon,
	component: OutlinePanel,
	isOpen: (editor) => editor.outlineOpen,
	setOpen: (editor, open) => {
		editor.outlineOpen = open;
	},
};

export function panelOf(stage: StageId): StagePanel {
	return stageById(stage).outline ? OUTLINE_PANEL : WORLD_SETTINGS_PANEL;
}
