// The editor's keys in one list (PLAN D98), shown in the editor at a key and on the Help page.
// It is drawn from what the key handler binds (`TOOLS`, `STAGES`, `SHORTCUTS`) and what the map
// answers to while it has the keyboard, so it names no key that does nothing and leaves out none
// that does.
import type { ContentPack } from '@map/packs';
import { ROUND_OUT_LABEL } from './round-out-words';
import {
	AREA_OPTION_KEYS,
	FIND_TOO,
	keyCap,
	PLAIN_ZOOM_KEYS,
	SHORTCUTS,
	type ShortcutAction,
} from './shortcuts';
import { STAGES, type StageId } from './stages';
import { type ToolDef, toolLabel, toolsOf } from './tools';

/** What the list is called, wherever it is opened from. */
export const KEYS_LABEL = 'Keyboard shortcuts';

/** A key, or keys pressed together, and what they do. */
export interface KeyEntry {
	label: string;
	/** A binding as the key handler takes it: "$mod+z". */
	binding?: string;
	/** Keys the map answers to, named in a few words (`keyCap`), where they are no binding. */
	keys?: string;
	/** A single key that does the same as the binding. */
	plain?: string;
	/** Another binding that does the same. */
	also?: string;
}

export interface KeyGroup {
	id: string;
	label: string;
	entries: KeyEntry[];
}

const bound = (label: string, action: ShortcutAction): KeyEntry => ({
	label,
	binding: SHORTCUTS[action],
});
const tool = (def: ToolDef, content: ContentPack): KeyEntry => ({
	label: toolLabel(def, content),
	binding: def.shortcut,
});

const ARROWS = ['↑', '↓', '←', '→'].map(keyCap).join(' ');
const FIRST_OPTION = AREA_OPTION_KEYS[0];
const LAST_OPTION = AREA_OPTION_KEYS[AREA_OPTION_KEYS.length - 1];
/** The stage someone who may only view a world is kept to. */
const VIEW_STAGE: StageId = 'view';

/** Every stage's tools once each, in the order the stages come. */
function toolsOfEveryStage(content: ContentPack): ToolDef[] {
	const seen = new Set<ToolDef>();
	for (const stage of STAGES) for (const def of toolsOf(stage.id, content)) seen.add(def);
	return [...seen];
}

/**
 * The keys, in groups. `editing` is whether the world may be changed here: where it is only
 * viewed, the keys that change it do nothing and are left out.
 */
export function keyGroups(content: ContentPack, editing = true): KeyGroup[] {
	const view: KeyGroup = {
		id: 'view',
		label: 'View',
		entries: [
			{ ...bound('Zoom in', 'zoomIn'), plain: PLAIN_ZOOM_KEYS.in[0] },
			{ ...bound('Zoom out', 'zoomOut'), plain: PLAIN_ZOOM_KEYS.out[0] },
			bound('Fit world', 'fit'),
			bound('Show or change the grid', 'grid'),
			{ label: 'Pan while held', keys: keyCap('Space') },
			{ ...bound('Find a name', 'find'), also: FIND_TOO },
			bound('Open or close Details', 'details'),
			bound('Previous Details', 'detailsPrevious'),
			bound('Next Details', 'detailsNext'),
			bound(KEYS_LABEL, 'keys'),
		],
	};
	const map: KeyGroup = {
		id: 'map',
		label: 'Canvas',
		entries: [
			{ label: 'Move the pointer', keys: ARROWS },
			{ label: 'Move in larger steps', keys: `${keyCap('Shift')} with an arrow` },
			{
				label: editing
					? 'Select, name, place, draw or measure at the pointer'
					: 'Select or measure at the pointer',
				keys: keyCap('Enter'),
			},
			...(editing
				? [
						{
							label: 'Place without snapping',
							keys: `${keyCap('Alt')} ${keyCap('Enter')}`,
						},
						{ label: 'Remove what is selected', keys: keyCap('Delete') },
					]
				: []),
			{ label: 'Cancel, then close the panel', keys: keyCap('Escape') },
		],
	};
	if (!editing) {
		return [
			{
				id: 'tools',
				label: 'Tools',
				entries: toolsOf(VIEW_STAGE, content).map((def) => tool(def, content)),
			},
			view,
			map,
		];
	}
	return [
		{
			id: 'stages',
			label: 'Stages',
			entries: STAGES.map((stage) => ({ label: stage.label, binding: stage.shortcut })),
		},
		{
			id: 'tools',
			label: 'Tools',
			entries: [
				...toolsOfEveryStage(content).map((def) => tool(def, content)),
				{
					label: 'Tool options',
					keys: `${keyCap(FIRST_OPTION)} to ${keyCap(LAST_OPTION)}`,
				},
			],
		},
		view,
		{
			id: 'changes',
			label: 'Changes',
			entries: [
				bound('Save', 'save'),
				bound('Undo', 'undo'),
				bound('Redo', 'redo'),
				bound('Smaller brush', 'brushSmaller'),
				bound('Larger brush', 'brushLarger'),
			],
		},
		{
			id: 'name',
			label: 'A selected name',
			entries: [
				bound('Rename', 'rename'),
				bound('Hide or show it', 'nameHidden'),
				bound('Smaller', 'barSmaller'),
				bound('Larger', 'barLarger'),
				bound('Reset size', 'barSize'),
				bound('Default placement', 'barDefault'),
			],
		},
		{
			id: 'road',
			label: 'A selected road or trail',
			entries: [bound('Switch between road and trail', 'barType')],
		},
		{
			id: 'piece',
			label: 'A selected piece',
			entries: [
				bound('Change type', 'barType'),
				{ label: 'Pick it up or put it down', keys: keyCap('Enter') },
				{ label: 'Carry it', keys: ARROWS },
			],
		},
		{
			id: 'bend',
			label: 'A bend of a selected route',
			entries: [
				{ label: 'Move it', keys: ARROWS },
				{ label: 'Move in larger steps', keys: `${keyCap('Shift')} with an arrow` },
				{ label: 'Remove it', keys: keyCap('Delete') },
			],
		},
		{
			id: 'peak',
			label: 'A selected peak',
			entries: [
				bound('Smaller', 'barSmaller'),
				bound('Larger', 'barLarger'),
				bound('Reset size', 'barSize'),
				bound('Turn volcano on or off', 'peakShape'),
				bound('Reset peak', 'barDefault'),
			],
		},
		{
			id: 'round-out',
			label: ROUND_OUT_LABEL,
			entries: [bound('Next issue', 'roundOutNext'), bound('Previous issue', 'roundOutPrevious')],
		},
		map,
	];
}
