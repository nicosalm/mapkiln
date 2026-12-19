<!--
	The outline (PLAN D34): everything named on the map as a list, by kind, with the names
	that have nothing to hold on to first. It is how the map's content is reached without a
	pointer: a name is selected, changed, removed or pointed at another place from here. Where
	the world is only viewed it lists the same names, to select and bring into view, with
	nothing to change them by. Routes have no names: they are listed after the names, each told
	by the settlements it runs between and by how long it is, to select, bring into view and
	remove. A click on a row selects it and brings it into view; a double click puts it in the
	middle of the canvas, as finding a name does. A name with a description opens to it under
	its row, where each thing it mentions is a link to that thing's row (PLAN M6).
-->
<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import MapPinIcon from '@lucide/svelte/icons/map-pin';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ShrinkIcon from '@lucide/svelte/icons/shrink';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NamedEntity } from '@map/doc';
	import { NAMED_TYPES } from '@map/engine';
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import DescriptionText from './description-text.svelte';
	import type { Editor, RouteListing } from './editor.svelte';
	import { capitalized, groupLabel, isLine, isPainted } from './names';
	import { formatDistance } from './scale';
	import { toolLabel, toolPainting, toolsOf } from './tools';

	let { editor }: { editor: Editor } = $props();

	/**
	 * A row of the outline: a name, or a route told by what it runs between. Either is selected,
	 * put in the middle of the canvas, renamed and removed from its row in the same way.
	 */
	interface Row {
		key: string;
		/** What bears its name and its description: none for a route that has no name. */
		entity: NamedEntity | undefined;
		title: string;
		/** What it is, beside its title: a name's kind, a route's class and length. */
		note: string;
		renameLabel: string;
		removeLabel: string;
		selected: () => boolean;
		select: () => void;
		center: () => void;
		rename: () => void;
		remove: () => void;
	}

	const UNPLACED_ID = 'unplaced';
	const ROUTES_ID = 'routes';

	const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
	const byName = (a: NamedEntity, b: NamedEntity) => text(a.name, b.name) || (a.id < b.id ? -1 : 1);
	/** Routes told by settlements first, by what they are told by; then the rest, the longest first. */
	const byTitle = (a: RouteListing, b: RouteListing) => {
		if (a.title !== undefined && b.title !== undefined) return text(a.title, b.title) || text(a.id, b.id);
		if (a.title !== undefined || b.title !== undefined) return a.title === undefined ? 1 : -1;
		return text(a.label, b.label) || (b.lengthM ?? 0) - (a.lengthM ?? 0) || text(a.id, b.id);
	};

	/** What a route is beside what it is told by: its class where that does not head the row, and its length. */
	function noteOf({ title, label, lengthM }: RouteListing): string {
		const length = lengthM === undefined ? [] : [formatDistance(lengthM, editor.units)];
		return [...(title === undefined ? [] : [label]), ...length].join(', ');
	}

	/** What a route is called where a control acts on it. */
	function spoken(route: RouteListing): string {
		const note = route.title ?? noteOf(route);
		return note.length > 0 ? `the ${route.noun}: ${note}` : `the ${route.noun}`;
	}

	const nameRow = (entity: NamedEntity): Row => ({
		key: entity.id,
		entity,
		title: entity.name,
		note: capitalized(editor.nounOfEntity(entity)),
		renameLabel: `Rename ${entity.name}`,
		removeLabel: `Remove the name ${entity.name}`,
		selected: () => entity.id === editor.selectedId,
		select: () => editor.reveal(entity.id),
		center: () => editor.centerNamed(entity.id),
		rename: () => editor.rename(entity.id),
		remove: () => editor.removeName(entity.id),
	});

	const routeRow = (route: RouteListing): Row => ({
		key: route.id,
		entity: editor.entity(route.entityId),
		title: route.title ?? route.label,
		note: noteOf(route),
		// The button that names a road renames one that has a name.
		renameLabel: route.named ? `Rename ${route.title}` : `Name ${spoken(route)}`,
		removeLabel: `Remove ${spoken(route)}`,
		selected: () => route.id === editor.selectedRouteId,
		select: () => editor.revealRoute(route.id),
		center: () => editor.centerRoute(route.id),
		rename: () => editor.renameRoute(route.id),
		remove: () => editor.removeRoute(route.id),
	});

	const unplaced = $derived(editor.unplaced.toSorted(byName));
	/** The names by kind, then the routes: roads are listed there, by their names where they have them. */
	const sections = $derived(
		[
			...NAMED_TYPES.filter((type) => !isLine(type)).map((type) => ({
				id: type as string,
				label: groupLabel(type, editor.content),
				rows: editor.entities
					.filter(
						(entity) => entity.type === type && !editor.isUnplaced(entity) && !editor.isOutsideWorld(entity),
					)
					.toSorted(byName)
					.map(nameRow),
			})),
			{
				id: ROUTES_ID,
				label: capitalized(editor.content.routes.plural),
				rows: editor.routeListings
					.filter((route) => !editor.isRouteOutsideWorld(route.id))
					.toSorted(byTitle)
					.map(routeRow),
			},
		].filter(({ rows }) => rows.length > 0),
	);

	/**
	 * The tools that put something of one's own on the map with a name, as this world calls
	 * them: "the Area, the Realm or the Settlement".
	 */
	const namingTools = $derived(
		new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(
			toolsOf('places', editor.content)
				.filter((tool) => tool.named && (tool.paints || tool.places))
				.map((tool) => `the ${toolLabel(tool, editor.content)}`),
		),
	);

	/** What the keyboard does to what its row lists, beyond pressing the row's buttons. */
	function onRowKeyDown(event: KeyboardEvent, row: Row): void {
		if (event.target !== event.currentTarget || !editor.canEdit) return;
		if (event.key === 'F2') {
			event.preventDefault();
			row.rename();
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			row.remove();
		}
	}

	/** A row's button, lit while the pointer is on the row or on what acts on it. */
	const ROW =
		'group-hover/row:bg-surface-hover focus-visible:ring-ring/50 flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-3';
	/**
	 * What acts on a row lies over its end while the pointer or the keyboard is on it, so a row
	 * keeps its whole width for what it says; until then it takes no press from the row.
	 */
	const ROW_ACTIONS =
		'pointer-events-none absolute inset-y-0 right-0 flex items-center rounded-r-md pl-1 opacity-0 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100';
	/** The ground under them, as the row's is there: the panel's, or a row's the pointer is on. */
	const ROW_ACTIONS_GROUND = 'bg-surface-raised group-hover/row:bg-surface-hover';

	/** What a mark beside a name says: under the pointer, and to a screen reader in its row's name. */
	const NAME_HIDDEN = 'name hidden';
	const NO_ROOM = 'no room on the map';

	/** The names whose descriptions are open under their rows, by id. */
	const opened = new SvelteSet<string>();
	const regionPrefix = $props.id();
	const regionOf = (id: string) => `${regionPrefix}-${id}`;

	let body = $state<HTMLElement>();
	const selectedKey = $derived(editor.selectedRouteId ?? editor.selectedId);
	const rowOf = (key: string | undefined) =>
		key === undefined ? undefined : body?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);

	/** What is selected, on the map or here, has its row brought into view. */
	$effect(() => {
		rowOf(selectedKey)?.scrollIntoView({ block: 'nearest' });
	});

	/**
	 * Follows a mention to what it names: selects it and brings it into view, as its row does,
	 * opens its description and takes the keyboard to its row.
	 */
	async function follow(id: string): Promise<void> {
		const thing = editor.entity(id);
		if (!thing) return;
		editor.revealNamed(id);
		if (thing.description) opened.add(id);
		await tick();
		rowOf(selectedKey)?.querySelector('button')?.focus();
	}
</script>

<!--
	Where a name is not on the map, for those who edit it: hidden by hand, to show again; or with no
	room, to put by hand where it shows faded once selected. A viewer can do neither.
-->
{#snippet nameMarks(id: string | undefined)}
	{#if editor.canEdit && id !== undefined}
		{#if editor.labelOf(id)?.hidden}
			{@render nameMark(EyeOffIcon, NAME_HIDDEN)}
		{:else if editor.crowdedOut.has(id)}
			{@render nameMark(ShrinkIcon, NO_ROOM)}
		{/if}
	{/if}
{/snippet}

{#snippet nameMark(Icon: typeof EyeOffIcon, meaning: string)}
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<!-- The row is the tab stop: a second one inside its button would be a control within a control. -->
				{@const { tabindex: _tabindex, ...shown } = props}
				<span {...shown} class="inline-flex shrink-0 self-center">
					<Icon class="text-fg-muted size-3.5" aria-hidden="true" />
				</span>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="top">{capitalized(meaning)}</Tooltip.Content>
	</Tooltip.Root>
	<span class="sr-only">, {meaning}</span>
{/snippet}

{#snippet actions(row: Row)}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={row.renameLabel}
		onclick={() => {
			row.select();
			row.rename();
		}}
	>
		<PencilIcon />
	</Button>
	<Button variant="ghost" size="icon-sm" aria-label={row.removeLabel} onclick={row.remove}>
		<Trash2Icon />
	</Button>
{/snippet}

<!-- The button that opens a name's description under its row, where it has one. -->
{#snippet disclosure(entity: NamedEntity | undefined)}
	{#if entity?.description}
		{@const open = opened.has(entity.id)}
		<Button
			variant="ghost"
			size="icon-xs"
			class="text-fg-muted aria-expanded:bg-transparent"
			aria-label={`Description of ${entity.name}`}
			aria-expanded={open}
			aria-controls={open ? regionOf(entity.id) : undefined}
			onclick={() => (open ? opened.delete(entity.id) : opened.add(entity.id))}
		>
			<ChevronDownIcon class={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
		</Button>
	{/if}
{/snippet}

{#snippet description(entity: NamedEntity | undefined, inset: string)}
	{#if entity?.description && opened.has(entity.id)}
		<div id={regionOf(entity.id)} class="{inset} text-xs leading-5" data-slot="outline-description">
			<DescriptionText {editor} parts={entity.description} onmention={follow} />
		</div>
	{/if}
{/snippet}

{#if editor.outlineOpen}
	<section
		aria-label="Outline"
		class="{PANEL} {PANEL_DOCK}"
	>
		<div class={PANEL_HEADER}>
			<h2 class={PANEL_TITLE}>Outline</h2>
			<Button variant="ghost" size="icon" aria-label="Close outline" onclick={() => (editor.outlineOpen = false)}>
				<XIcon />
			</Button>
		</div>
		<div class={PANEL_BODY} bind:this={body}>
			{#if editor.entities.length === 0}
				<p class="text-fg-muted text-sm">
					{#if editor.canEdit}
						Nothing is named yet. Click a land, a sea, a lake, a range, a forest or a river on the map and type its name,
						or put something of your own there with {namingTools} tool.
					{:else if editor.readOnly}
						Nothing is named yet.
					{:else}
						Nothing is named yet. Names are given in Places.
					{/if}
				</p>
			{/if}
			{#if unplaced.length > 0}
				<section aria-labelledby={`outline-${UNPLACED_ID}`} class="flex flex-col gap-2">
					<h3 id={`outline-${UNPLACED_ID}`} class="text-fg-muted {EYEBROW}">
						Unplaced
					</h3>
					<p class="text-fg-muted text-xs">
						{#if editor.canEdit}
							What these named is gone from the map. Place a name on another of its kind, paint ground again
							for one that was painted, or remove the name.
						{:else}
							What these named is gone from the map.
						{/if}
					</p>
					<ul class="flex flex-col gap-1">
						{#each unplaced as entity (entity.id)}
							<li class="flex flex-col gap-1 rounded-md border p-2" data-row={entity.id}>
								<div class="flex items-center justify-between gap-1">
									<span class="text-sm font-medium">{entity.name}</span>
									{@render disclosure(entity)}
								</div>
								<span class="text-fg-muted text-xs">
									No {editor.nounOfEntity(entity)} where it was.
								</span>
								{@render description(entity, '')}
								{#if editor.canEdit}
									<div class="flex items-center gap-1">
										{#if isPainted(entity.type)}
											{@const PaintIcon = toolPainting(entity.type)?.icon}
											<Button
												variant="outline"
												size="sm"
												aria-label={`Paint ground for ${entity.name}`}
												onclick={() => editor.paintInto(entity.id)}
											>
												{#if PaintIcon}<PaintIcon />{/if}
												Paint
											</Button>
										{:else}
											<Button
												variant="outline"
												size="sm"
												aria-label={`Place ${entity.name}`}
												aria-pressed={editor.placingId === entity.id}
												onclick={() =>
													editor.placingId === entity.id ? editor.stopPlacing() : editor.startPlacing(entity.id)}
											>
												<MapPinIcon />
												Place
											</Button>
										{/if}
										<span class="flex-1"></span>
										{@render actions(nameRow(entity))}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#each sections as section (section.id)}
				<section aria-labelledby={`outline-${section.id}`} class="flex flex-col gap-1">
					<h3 id={`outline-${section.id}`} class="text-fg-muted {EYEBROW}">
						{section.label}
					</h3>
					<ul class="flex flex-col">
						{#each section.rows as row (row.key)}
							{@const selected = row.selected()}
							<li class="flex flex-col" data-row={row.key}>
								<!-- The row alone is lit while selected: its description reads on the panel's own ground. -->
								<div class={['flex items-center gap-1 rounded-md pr-1', selected && 'bg-surface-hover']}>
									<div class="group/row relative flex min-w-0 flex-1">
										<!-- Its name is kept whole while there is room for it: what it is gives way first. -->
										<button
											type="button"
											class={ROW}
											aria-current={selected ? 'true' : undefined}
											aria-keyshortcuts={editor.canEdit ? 'F2 Delete' : undefined}
											onclick={row.select}
											ondblclick={row.center}
											onkeydown={(event) => onRowKeyDown(event, row)}
										>
											<span class="max-w-full shrink-0 truncate font-medium">{row.title}</span>
											{#if row.note.length > 0}
												<span class="text-fg-muted truncate text-xs tabular-nums">{row.note}</span>
											{/if}
											{@render nameMarks(row.entity?.id)}
										</button>
										{#if editor.canEdit}
											<div class={[ROW_ACTIONS, selected ? 'bg-surface-hover' : ROW_ACTIONS_GROUND]}>
												{@render actions(row)}
											</div>
										{/if}
									</div>
									{@render disclosure(row.entity)}
								</div>
								{@render description(row.entity, 'px-2 pb-2')}
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	</section>
{/if}
