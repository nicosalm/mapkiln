// The state of Round out in the editor (PLAN D150): whether it is open, which kind of issue is
// shown, and the current issue. Going to an issue selects its thing and centers the map on it.
// The user fixes it with the editor's own tools, and the issue leaves the list when it no
// longer applies.
import MapPinIcon from '@lucide/svelte/icons/map-pin';
import NotebookPenIcon from '@lucide/svelte/icons/notebook-pen';
import PencilIcon from '@lucide/svelte/icons/pencil';
import type { NamedEntity } from '@map/doc';
import type { Unnamed } from '@map/engine';
import type { Component } from 'svelte';
import { detailFieldsOf, hasDetails } from './details';
import type { Editor } from './editor.svelte';
import { isPainted, nounOf } from './names';
import {
	type BrokenLink,
	countsOf,
	ISSUE_KINDS,
	type Issue,
	type IssueKind,
	issuesOf,
	type Rounded,
} from './round-out';
import { toolPainting } from './tools';

/** One kind of issue, or all of them. */
export type KindFilter = IssueKind | 'all';

export const ALL_KINDS = { id: 'all', label: 'All' } as const;

/** A one-press start on fixing an issue. */
export interface IssueAction {
	label: string;
	icon: Component;
	run(): void;
}

/** Opens the thing's Details for editing. Not offered while they are already open. */
function editDetails(editor: Editor, entity: NamedEntity): IssueAction | undefined {
	if (editor.detailsId === entity.id) return undefined;
	return {
		label: 'Edit Details',
		icon: NotebookPenIcon,
		run: () => editor.openDetails(entity.id, { edit: true }),
	};
}

/**
 * The action for each kind of issue about a named thing, or none while that action is already
 * under way. A name that does not fit has none: the bar over the selected name resizes, hides or
 * resets it, and the name can be dragged.
 */
const ACTIONS: Record<
	Exclude<IssueKind, 'unnamed'>,
	(editor: Editor, entity: NamedEntity) => IssueAction | undefined
> = {
	unplaced: (editor, entity) => {
		if (isPainted(entity.type)) {
			return {
				label: 'Paint',
				icon: toolPainting(entity.type)?.icon ?? MapPinIcon,
				run: () => editor.paintInto(entity.id),
			};
		}
		if (editor.placingId === entity.id) return undefined;
		return { label: 'Place', icon: MapPinIcon, run: () => editor.startPlacing(entity.id) };
	},
	link: editDetails,
	crowded: () => undefined,
	duplicate: (editor, entity) => {
		const { naming } = editor;
		const renaming = naming && 'entityId' in naming && naming.entityId === entity.id;
		return renaming
			? undefined
			: { label: 'Rename', icon: PencilIcon, run: () => editor.rename(entity.id) };
	},
	empty: editDetails,
};

function brokenLinksOf(editor: Editor, entity: NamedEntity): BrokenLink[] {
	if (!entity.fields) return [];
	const fields = detailFieldsOf(editor.content, editor.customFields, entity, editor.kindOf(entity));
	return fields.flatMap(({ id, label }) => {
		const value = entity.fields?.[id];
		return value && 'entity' in value && !editor.entity(value.entity)
			? [{ label, name: value.name }]
			: [];
	});
}

/** Reads the world's named things for Round out. It skips things outside the world's edges, as the outline does. */
export function roundedOf(editor: Editor): Rounded[] {
	return editor.entities
		.filter((entity) => !editor.isOutsideWorld(entity))
		.map((entity) => ({
			id: entity.id,
			name: entity.name,
			noun: editor.nounOfEntity(entity),
			unplaced: editor.isUnplaced(entity),
			crowded: editor.crowdedOut.has(entity.id),
			detailed: hasDetails(entity),
			brokenLinks: brokenLinksOf(editor, entity),
		}));
}

/** An unnamed thing's id: its kind and the point the engine gives it, which stand while the thing does. */
function unnamedId({ thing, x, y }: Unnamed): string {
	const kind = 'classId' in thing ? thing.classId : 'body' in thing ? thing.body : thing.type;
	return `${kind}:${Math.round(x)}:${Math.round(y)}`;
}

export class RoundOut {
	readonly #editor: Editor;
	/** The button that opens Round out. Focus returns to it when Escape closes the strip. */
	opener = $state<HTMLElement | null>(null);
	#open = $state(false);
	#filter = $state<KindFilter>(ALL_KINDS.id);
	/** A copy of the current issue. It stays shown after the issue is resolved, until the next step. */
	#seen = $state.raw<Issue>();
	/** The current issue's index in `issues`. When it is resolved, the next issue takes this index. */
	#index = 0;
	/** The map's unnamed things, by id, as the engine last listed them. */
	#unnamed = $state.raw<ReadonlyMap<string, Unnamed>>(new Map());
	/** Opened, and the engine has not listed the unnamed things yet: its list may hold the first issue. */
	#opening = false;
	/** Counts the engine's lists asked for: only the answer to the latest is kept. */
	#asked = 0;
	/** Every issue in the world. Computed only while something reads it. */
	readonly all = $derived.by(() =>
		issuesOf(
			roundedOf(this.#editor),
			[...this.#unnamed].map(([id, { thing }]) => ({
				id,
				noun: nounOf(this.#editor.content, thing),
			})),
		),
	);
	readonly counts = $derived(countsOf(this.all));
	/** The issues of the chosen kind. */
	readonly issues = $derived(
		this.#filter === ALL_KINDS.id ? this.all : this.all.filter(({ kind }) => kind === this.#filter),
	);
	/** The current issue's index in `issues`, or undefined once it is resolved. */
	readonly position = $derived.by(() => {
		const key = this.#seen?.key;
		const at = key === undefined ? -1 : this.issues.findIndex((issue) => issue.key === key);
		return at < 0 ? undefined : at;
	});

	constructor(editor: Editor) {
		this.#editor = editor;
	}

	get open(): boolean {
		return this.#open;
	}

	get filter(): KindFilter {
		return this.#filter;
	}

	/** The kinds that have issues, with their counts. */
	get kinds(): { id: IssueKind; label: string; count: number }[] {
		return ISSUE_KINDS.map(({ id, label }) => ({ id, label, count: this.counts[id] })).filter(
			({ count }) => count > 0,
		);
	}

	/** The current issue: its live version, or the kept copy once it is resolved. */
	get current(): Issue | undefined {
		const at = this.position;
		return at === undefined ? this.#seen : this.issues[at];
	}

	get resolved(): boolean {
		return this.#seen !== undefined && this.position === undefined;
	}

	/** The action for the current issue, if it is unresolved and its kind has one. */
	get action(): IssueAction | undefined {
		const issue = this.current;
		if (!issue || this.resolved) return undefined;
		if (issue.kind === 'unnamed') {
			const thing = this.#unnamed.get(issue.unnamedId ?? '');
			const { naming } = this.#editor;
			// Going to an unnamed thing opens its name field. The button opens it again once it is shut.
			if (!thing || (naming && 'candidates' in naming)) return undefined;
			return { label: 'Name', icon: PencilIcon, run: () => void this.#editor.nameUnnamed(thing) };
		}
		const entity = this.#editor.entity(issue.entityId);
		return entity ? ACTIONS[issue.kind](this.#editor, entity) : undefined;
	}

	/**
	 * Opens at the first issue, once the engine has listed the unnamed things: they stand before
	 * others, so an issue shown sooner would turn out not to be the first. It switches to Places and
	 * the Select tool, which show the bar over a selected name.
	 */
	show(): void {
		if (this.#editor.readOnly) return;
		this.#editor.stage = 'places';
		this.#editor.tool = 'select';
		this.#open = true;
		this.#opening = true;
		this.#seen = undefined;
		this.#index = 0;
	}

	close(): void {
		this.#open = false;
		this.#seen = undefined;
	}

	toggle(): void {
		if (this.#open) this.close();
		else this.show();
	}

	/** Asks the engine again for the map's unnamed things. The strip calls it when the map changes. */
	async refresh(): Promise<void> {
		const asked = ++this.#asked;
		const listed = await this.#editor.unnamedThings();
		if (asked !== this.#asked) return;
		this.#unnamed = new Map(listed.map((each) => [unnamedId(each), each]));
		// Only the first list after opening starts the steps. A later one comes while the user is
		// working, and moving the map then would take them from what they are doing.
		const opening = this.#opening;
		this.#opening = false;
		if (opening && this.#open && this.#seen === undefined) this.next();
	}

	/** Shows one kind of issue, or all, starting from the first. */
	choose(filter: KindFilter): void {
		this.#filter = filter;
		this.#restart();
	}

	/** Goes to the next issue and wraps at the end. After a resolved issue, the next one is at the same index. */
	next(): void {
		const at = this.position;
		this.#goTo(at === undefined ? this.#index : at + 1);
	}

	/** Goes to the previous issue and wraps at the start. */
	previous(): void {
		this.#goTo((this.position ?? this.#index) - 1);
	}

	/** Centers the map on the current issue's thing again. */
	revisit(): void {
		const at = this.position;
		if (at !== undefined) this.#goTo(at);
		else if (this.#seen?.entityId !== undefined) this.#editor.centerNamed(this.#seen.entityId);
	}

	act(): void {
		this.action?.run();
	}

	#restart(): void {
		this.#seen = undefined;
		this.#index = 0;
		this.next();
	}

	#goTo(index: number): void {
		const count = this.issues.length;
		if (count === 0) {
			this.#seen = undefined;
			return;
		}
		this.#index = ((index % count) + count) % count;
		const issue = this.issues[this.#index];
		this.#seen = issue;
		if (!issue) return;
		const editor = this.#editor;
		const unnamed = this.#unnamed.get(issue.unnamedId ?? '');
		if (unnamed) void editor.nameUnnamed(unnamed);
		else if (issue.entityId === undefined) return;
		else if (issue.kind === 'unplaced') {
			// An unplaced name has no thing to center on. The outline lists it first, with its Place or Paint button.
			editor.outlineOpen = true;
			editor.reveal(issue.entityId);
		} else editor.centerNamed(issue.entityId);
	}
}

const roundOuts = new WeakMap<Editor, RoundOut>();

/** An editor's Round out. The Outline's button, the strip and the page's keys share it. */
export function roundOutOf(editor: Editor): RoundOut {
	let roundOut = roundOuts.get(editor);
	if (!roundOut) {
		roundOut = new RoundOut(editor);
		roundOuts.set(editor, roundOut);
	}
	return roundOut;
}
