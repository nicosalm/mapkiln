<!--
	The outline (PLAN D34): everything named on the map as a list, by kind, with the names
	that have nothing to hold on to first. It is how the map's content is reached without a
	pointer: a name is selected, changed, removed or pointed at another place from here. Where
	the world is only viewed it lists the same names, to select and bring into view, with
	nothing to change them by. Routes have no names: they are listed after the names, each told
	by the settlements it runs between and by how long it is, to select, bring into view and
	remove. A click on a row selects it and brings it into view; a double click puts it in the
	middle of the canvas, as finding a name does. Search narrows the list to the names, and the kinds,
	that hold what is typed, in the order it has. The arrow at a named row's left opens its
	Details beside the outline (PLAN D139). A world can have thousands of names, so only the rows
	near the ones that show are drawn (`windowed-rows.svelte`).
-->
<script lang="ts">
	import ArrowDownUpIcon from '@lucide/svelte/icons/arrow-down-up';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import ListChecksIcon from '@lucide/svelte/icons/list-checks';
	import MapPinIcon from '@lucide/svelte/icons/map-pin';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NamedEntity } from '@map/doc';
	import { NAMED_TYPES } from '@map/engine';
	import { tick } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import ClippedText from '../components/clipped-text.svelte';
	import WindowedRows from '../components/windowed-rows.svelte';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE, ROW_ICON } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import { hasDetails, otherNameOf } from './details';
	import DetailsPanel from './details-panel.svelte';
	import type { Editor, RouteListing } from './editor.svelte';
	import { answers, otherNameFound } from './find';
	import MenuButton from './menu-button.svelte';
	import { capitalized, goesWithName, groupLabel, isLine, isPainted, NAME_GROUPS } from './names';
	import { byTitle, isOutlineOrder, KeptSort, keptOutlineOrder, type Listed, listedByDistance, OUTLINE_ORDERS, type OutlineOrder } from './outline-order';
	import { roundOutOf } from './round-out.svelte';
	import { ROUND_OUT_HINT, ROUND_OUT_LABEL } from './round-out-words';
	import { formatDistance } from './scale';
	import ShortcutHint from './shortcut-hint.svelte';
	import { SHORTCUTS } from './shortcuts';
	import { byText } from './text-order';
	import ToolButton from './tool-button.svelte';
	import { toolPainting } from './tools';
	import type { Point } from './view';

	let { editor }: { editor: Editor } = $props();

	/** Something the outline lists: a name, or a route, which has an entity only where it has a name. */
	type OutlineItem = Listed &
		({ entity: NamedEntity; route?: undefined } | { entity: NamedEntity | undefined; route: RouteListing });

	interface Section {
		id: string;
		label?: string;
		items: OutlineItem[];
	}

	/**
	 * An item as its row shows it, worked out only for the rows that are drawn. A name and a route
	 * are selected, put in the middle of the canvas, renamed and removed in the same way.
	 */
	interface Row {
		entity: NamedEntity | undefined;
		title: string;
		/** What it is, beside its title: a name's kind, a route's class and length. */
		note: string;
		/** Whether its name is hidden by hand. */
		hidden: boolean;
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

	const roundOut = $derived(roundOutOf(editor));

	let order = $state<OutlineOrder>(keptOutlineOrder.read() ?? 'category');
	/** Whether rows are listed under headings by what they are, which then goes unsaid on each. */
	const byCategory = $derived(order === 'category');
	/** Whether rows are listed by where they lie, which is worked out only then. */
	const byDistance = $derived(order === 'distance');
	const byName = (a: NamedEntity, b: NamedEntity) => byText(a.name, b.name) || (a.id < b.id ? -1 : 1);
	/** Routes told by settlements first, by what they are told by; then the rest, the longest first. */
	const byEnds = (a: RouteListing, b: RouteListing) => {
		if (a.title !== undefined && b.title !== undefined) return byText(a.title, b.title) || byText(a.id, b.id);
		if (a.title !== undefined || b.title !== undefined) return a.title === undefined ? 1 : -1;
		return byText(a.label, b.label) || (b.lengthM ?? 0) - (a.lengthM ?? 0) || byText(a.id, b.id);
	};

	const titleOf = (route: RouteListing) => route.title ?? route.label;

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

	/** What a name is, beside it: left out where its section's heading says it already (Land, Rivers). */
	function kindNote(entity: NamedEntity): string {
		const noun = editor.nounOfEntity(entity);
		return byCategory && noun === NAME_GROUPS[entity.type].noun ? '' : capitalized(noun);
	}

	const isHidden = (entity: NamedEntity | undefined) => entity !== undefined && editor.labelOf(entity.id)?.hidden === true;

	const nameRow = (entity: NamedEntity): Row => ({
		entity,
		title: entity.name,
		note: kindNote(entity),
		hidden: isHidden(entity),
		renameLabel: `Rename ${entity.name}`,
		removeLabel: `Remove the ${goesWithName(entity.type) ? editor.nounOfEntity(entity) : 'name'} ${entity.name}`,
		selected: () => entity.id === editor.selectedId,
		select: () => editor.reveal(entity.id),
		center: () => editor.centerNamed(entity.id),
		rename: () => editor.rename(entity.id),
		remove: () => editor.removeName(entity.id),
	});

	const routeRow = (route: RouteListing): Row => {
		const entity = editor.entity(route.entityId);
		return {
			entity,
			title: titleOf(route),
			note: noteOf(route),
			hidden: isHidden(entity),
			// The button that names a road renames one that has a name.
			renameLabel: route.named ? `Rename ${route.title}` : `Name ${spoken(route)}`,
			removeLabel: `Remove ${spoken(route)}`,
			selected: () => route.id === editor.selectedRouteId,
			select: () => editor.revealRoute(route.id),
			center: () => editor.centerRoute(route.id),
			rename: () => editor.renameRoute(route.id),
			remove: () => editor.removeRoute(route.id),
		};
	};

	const nameItem = (entity: NamedEntity): OutlineItem => ({
		key: entity.id,
		title: entity.name,
		at: byDistance ? editor.pageOf(editor.standing(entity)) : undefined,
		entity,
	});
	const routeItem = (route: RouteListing): OutlineItem => ({
		key: route.id,
		title: titleOf(route),
		at: byDistance ? editor.routeMiddleOf(route.id) : undefined,
		entity: editor.entity(route.entityId),
		route,
	});
	/** A row found by the other name of what it lists says that name, in place of what the thing is. */
	function rowFor(item: OutlineItem): Row {
		const row = item.route ? routeRow(item.route) : nameRow(item.entity);
		const otherName = otherNameOf(editor.content, item.entity);
		return { ...row, note: otherNameFound(typed, { name: row.title, otherName }) ?? row.note };
	}

	/** What an item is in a word, which a search finds it by as well as by its title. */
	const kindOf = (item: OutlineItem) => (item.route ? item.route.noun : editor.nounOfEntity(item.entity));

	const SEARCH = 'Search outline';
	let searching = $state(false);
	let typed = $state('');
	const wanted = $derived(typed.trim());
	let searchField = $state<HTMLInputElement | null>(null);
	let searchButton = $state<HTMLElement | null>(null);

	async function startSearch(): Promise<void> {
		searching = true;
		await tick();
		searchField?.focus();
	}

	function stopSearch(): void {
		searching = false;
		typed = '';
	}

	function onSearchKeyDown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			stopSearch();
			searchButton?.focus();
		} else if (event.key === 'Enter' && wanted.length > 0) {
			event.preventDefault();
			const first = sections[0]?.items[0];
			if (first) rowFor(first).select();
		}
	}

	// An outline opened again lists everything.
	$effect(() => {
		if (!editor.outlineOpen) stopSearch();
	});

	const unplaced = $derived(
		editor.unplaced
			.filter((entity) => answers(typed, entity.name, editor.nounOfEntity(entity), otherNameOf(editor.content, entity)))
			.toSorted(byName),
	);
	const names = $derived(
		editor.entities.filter(
			(entity) => !isLine(entity.type) && !editor.isUnplaced(entity) && !editor.isOutsideWorld(entity),
		),
	);
	const routes = $derived(editor.routeListings.filter(({ id }) => !editor.isRouteOutsideWorld(id)));

	const nameSort = new KeptSort<NamedEntity>(({ id }) => id, byName);
	const routeSort = new KeptSort<RouteListing>(({ id }) => id, byEnds);
	const titleSort = new KeptSort<OutlineItem>(({ key }) => key, byTitle);

	/** Every name and route in one list, made again only as they or the map change, never as the view moves. */
	const flat = $derived(byCategory ? [] : [...names.map(nameItem), ...routes.map(routeItem)]);

	/**
	 * How long the view holds still before a list by distance is ordered again. While the view moves
	 * the list keeps still, so a pan costs no reordering; while the pointer, or the keyboard's focus,
	 * is in the outline it keeps still too, so a row chosen, which may move the view, stays put.
	 */
	const RESORT_REST_MS = 150;
	const viewCenter = (): Point => ({ x: editor.view.centerX, y: editor.view.centerY });
	let sortCenter = $state<Point>(viewCenter());
	let outline = $state<HTMLElement>();

	/**
	 * Whether the pointer, or the keyboard's focus, is in the outline. Read when a reordering falls
	 * due, not kept from events: the outline shut under the pointer, or a focused row removed, sends
	 * no word of leaving, and would keep the list still for good.
	 */
	function held(): boolean {
		if (!outline?.isConnected) return false;
		const focused = document.activeElement;
		return outline.matches(':hover') || (!!focused && outline.contains(focused) && focused.matches(':focus-visible'));
	}

	$effect(() => {
		if (order !== 'distance') return;
		const center = viewCenter();
		let timer: ReturnType<typeof setTimeout>;
		const due = () => {
			if (held()) timer = setTimeout(due, RESORT_REST_MS);
			else sortCenter = center;
		};
		timer = setTimeout(due, RESORT_REST_MS);
		return () => clearTimeout(timer);
	});

	/** Orders a list by distance from where the view is now, at once: what going to a row asks for. */
	function resortNow(): void {
		if (order === 'distance') sortCenter = viewCenter();
	}

	/**
	 * By category, the names by kind, then the routes: roads are listed there, by their names where
	 * they have them. In any other order, every name and route in one list, without headings.
	 */
	const everySection = $derived.by((): Section[] => {
		if (order === 'name') return [{ id: order, items: titleSort.sort(flat) }];
		if (order === 'distance') return [{ id: order, items: listedByDistance(flat, sortCenter) }];
		const sorted = nameSort.sort(names);
		return [
			...NAMED_TYPES.map((type) => ({
				id: type as string,
				label: groupLabel(type, editor.content),
				items: sorted.filter((entity) => entity.type === type).map(nameItem),
			})),
			{
				id: ROUTES_ID,
				label: capitalized(editor.content.routes.plural),
				items: routeSort.sort(routes).map(routeItem),
			},
		].filter(({ items }) => items.length > 0);
	});
	/** What of them answers the search, in the same order. */
	const sections = $derived(
		wanted.length === 0
			? everySection
			: everySection
					.map((section) => ({
						...section,
						items: section.items.filter((item) =>
							answers(typed, item.title, kindOf(item), otherNameOf(editor.content, item.entity)),
						),
					}))
					.filter(({ items }) => items.length > 0),
	);

	// Details are paged through in the order the outline shows (PLAN D139). They shut with it.
	$effect(() => {
		if (!editor.outlineOpen) return;
		const listed = sections.flatMap(({ items }) => items.flatMap(({ entity }) => (entity ? [entity.id] : [])));
		editor.outlineIds = [...unplaced.map(({ id }) => id), ...listed];
	});

	function orderBy(value: string): void {
		if (!isOutlineOrder(value)) return;
		order = value;
		resortNow();
		keptOutlineOrder.keep(value);
	}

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

	/** A row's button. The row around it is lit as a whole, with its arrow and what acts on it. */
	const ROW =
		'focus-visible:ring-ring/50 flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden rounded-md py-1.5 pr-2 pl-1 text-left text-sm outline-none focus-visible:ring-3';
	/**
	 * What acts on a row lies over its end while the pointer or the keyboard is on it, so a row
	 * keeps its whole width for what it says; until then it takes no press from the row.
	 */
	const ROW_ACTIONS =
		'pointer-events-none absolute inset-y-0 right-0 flex items-center pl-1 opacity-0 group-focus-within/item:pointer-events-auto group-focus-within/item:opacity-100 group-hover/item:pointer-events-auto group-hover/item:opacity-100';
	/** The ground under them, as the row's is there: the panel's, or a row's the pointer is on. */
	const ROW_ACTIONS_GROUND = 'bg-surface-raised group-hover/item:bg-surface-hover';
	/** The height of a row: a line of small text and the room above and below it. */
	const ROW_REM = 2;
	/** A row as a whole: its arrow, its button and what acts on it, lit together. */
	const ITEM = 'group/item hover:bg-surface-hover flex h-full items-center rounded-md';

	/** Whether a row's actions, shown over its end, hide part of a text in it. */
	function underActions(text: HTMLElement): boolean {
		const actions = text.closest('li')?.querySelector<HTMLElement>('[data-row-actions]');
		if (!actions || getComputedStyle(actions).opacity === '0') return false;
		return text.getBoundingClientRect().right > actions.getBoundingClientRect().left;
	}

	/** Whether a row's name or what it is is cut short, or lies under its actions. */
	function partCut(text: HTMLElement): boolean {
		return [...text.children].some(
			(part) => part instanceof HTMLElement && (part.scrollWidth > part.clientWidth || underActions(part)),
		);
	}

	const NAME_HIDDEN = 'Name hidden on the map';

	let body = $state<HTMLElement>();
	const selectedKey = $derived(editor.selectedRouteId ?? editor.selectedId);
	const rowOf = (key: string | undefined) =>
		key === undefined ? undefined : body?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);

	/** What is selected, on the map or here, has its row brought into view, and again once the rows are ordered anew. */
	$effect(() => {
		void sortCenter;
		rowOf(selectedKey)?.scrollIntoView({ block: 'nearest' });
	});

</script>

<!--
	After a name hidden by hand, for those who edit it: an eye, which says so when pointed at; a
	screen reader hears it in the row's name. A viewer sees none, having nothing to do about it.
-->
{#snippet nameMarks(hidden: boolean)}
	{#if editor.canEdit && hidden}
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props: { tabindex: _focusable, ...props } })}
					<!-- Inside the row's button, so it takes no focus of its own: what it says is in the row's name. -->
					<span {...props} aria-hidden="true" class="shrink-0 self-center">
						<EyeOffIcon class="text-fg-muted size-3.5" />
					</span>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="left">{NAME_HIDDEN}</Tooltip.Content>
		</Tooltip.Root>
		<span class="sr-only">, {NAME_HIDDEN}</span>
	{/if}
{/snippet}

{#snippet actions(row: Row, lit: boolean)}
	<Button
		variant="ghost"
		size="icon-sm"
		class={lit ? ROW_ICON : undefined}
		aria-label={row.renameLabel}
		onclick={() => {
			row.select();
			row.rename();
		}}
	>
		<PencilIcon />
	</Button>
	<Button variant="ghost" size="icon-sm" class={lit ? ROW_ICON : undefined} aria-label={row.removeLabel} onclick={row.remove}>
		<Trash2Icon />
	</Button>
{/snippet}

<!--
	At a row's left, kept in its place on every row: the arrow to a name's Details, pointing where they
	open, where anything is written in them or they are open; else, for those who edit, a + that opens
	them to be written in, shown with the row's other actions.
-->
{#snippet detailsButton(entity: NamedEntity | undefined, shown: boolean, lit: boolean)}
	{@const open = entity !== undefined && editor.detailsId === entity.id}
	{@const written = open || (entity !== undefined && (hasDetails(entity) || editor.flagOf(entity.id) !== undefined))}
	<!-- One button either way, so the keyboard keeps its place as Details open and close. -->
	{#if entity && (written || editor.canEdit)}
		{@const Icon = written ? ChevronLeftIcon : PlusIcon}
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="icon-xs"
						class={[
							'shrink-0',
							lit ? ROW_ICON : 'text-fg-muted',
							!written &&
								!shown &&
								'opacity-0 group-focus-within/item:opacity-100 group-hover/item:opacity-100 focus-visible:opacity-100',
						]}
						aria-label={written ? `Details of ${entity.name}` : `Create Details page for ${entity.name}`}
						aria-pressed={written ? open : undefined}
						onclick={() =>
							open
								? editor.closeDetails()
								: editor.openDetails(entity.id, { edit: !written })}
					>
						<Icon />
					</Button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="left" class="flex items-center gap-2">
				{#if written}Details<ShortcutHint binding={SHORTCUTS.details} />{:else}Create Details page{/if}
			</Tooltip.Content>
		</Tooltip.Root>
	{:else}
		<span class="size-6 shrink-0" aria-hidden="true"></span>
	{/if}
{/snippet}

{#if editor.outlineOpen}
	<section
		aria-label="Outline"
		class="{PANEL} {PANEL_DOCK}"
		bind:this={outline}
		{@attach editor.docks}
	>
		<div class={PANEL_HEADER}>
			<h2 class={PANEL_TITLE}>Outline</h2>
			<div class="flex items-center">
				<!-- Round out leads to edits, so it is offered only where the world can be edited. -->
				{#if editor.canEdit}
					<ToolButton
						bind:ref={roundOut.opener}
						label={ROUND_OUT_LABEL}
						hint={ROUND_OUT_HINT}
						icon={ListChecksIcon}
						side="bottom"
						pressed={roundOut.open}
						onclick={() => roundOut.toggle()}
					/>
				{/if}
				{#if editor.entities.length > 0 || editor.routeListings.length > 0}
					<ToolButton
						bind:ref={searchButton}
						label={SEARCH}
						icon={SearchIcon}
						side="bottom"
						pressed={searching}
						onclick={() => (searching ? stopSearch() : startSearch())}
					/>
				{/if}
				<MenuButton label="Sort" icon={ArrowDownUpIcon}>
					<DropdownMenu.Label>Sort by</DropdownMenu.Label>
					<DropdownMenu.RadioGroup aria-label="Sort by" value={order} onValueChange={orderBy}>
						{#each OUTLINE_ORDERS as choice (choice.id)}
							<DropdownMenu.RadioItem value={choice.id}>{choice.label}</DropdownMenu.RadioItem>
						{/each}
					</DropdownMenu.RadioGroup>
				</MenuButton>
				<Button variant="ghost" size="icon" aria-label="Close outline" onclick={() => (editor.outlineOpen = false)}>
					<XIcon />
				</Button>
			</div>
		</div>
		{#if searching}
			<search class="shrink-0 border-b px-3 py-2">
				<InputGroup.Root class="h-8!">
					<InputGroup.Input
						bind:ref={searchField}
						bind:value={typed}
						aria-label={SEARCH}
						placeholder="Type part of a name or a type"
						autocomplete="off"
						spellcheck="false"
						onkeydown={onSearchKeyDown}
					/>
					<InputGroup.Addon><SearchIcon class="size-4 shrink-0 opacity-50" /></InputGroup.Addon>
				</InputGroup.Root>
			</search>
		{/if}
		<div class={PANEL_BODY} bind:this={body}>
			<!-- Its lists stand closer than a panel's settings do, so that more names show. -->
			<div class="flex flex-col gap-5">
				<p class={['text-fg-muted text-sm', !(wanted.length > 0 && sections.length === 0 && unplaced.length === 0) && 'sr-only']} role="status">
					{#if wanted.length > 0 && sections.length === 0 && unplaced.length === 0}Nothing matches “{wanted}”.{/if}
				</p>
				{#if editor.entities.length === 0}
					<p class="text-fg-muted text-sm">
						{#if editor.canEdit}
							There are no names yet. Click a place on the map and type its name.
						{:else if editor.readOnly}
							There are no names yet.
						{:else}
							There are no names yet. Open Places to add one.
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
								These names have nothing on the map to stand on. Place or paint them again, or remove them.
							{:else}
								These names have nothing on the map to stand on.
							{/if}
						</p>
						<ul class="flex flex-col gap-1">
							{#each unplaced as entity (entity.id)}
								<li class="flex flex-col gap-1 rounded-md border p-2" data-row={entity.id}>
									<div class="group/item flex items-center gap-1">
										{@render detailsButton(entity, true, false)}
										<ClippedText text={entity.name}>
											{#snippet element({ reveal })}
												<span {@attach reveal} class="min-w-0 truncate text-sm font-medium">{entity.name}</span>
											{/snippet}
										</ClippedText>
									</div>
									<span class="text-fg-muted text-xs">
										The {editor.nounOfEntity(entity)} is no longer on the map.
									</span>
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
											{@render actions(nameRow(entity), false)}
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/if}
				{#each sections as section (section.id)}
					<section aria-labelledby={section.label && `outline-${section.id}`} class="flex flex-col gap-1">
						{#if section.label}
							<h3 id={`outline-${section.id}`} class="text-fg-muted {EYEBROW}">
								{section.label}
							</h3>
						{/if}
						<!-- Out into the panel's margin by the arrow's room, so a name stands just in from its heading. -->
						<WindowedRows
							class="-mx-2"
							items={section.items}
							keyOf={({ key }) => key}
							rowRem={ROW_REM}
							scroller={body}
							keep={selectedKey}
						>
							{#snippet item(listed)}
								{@const row = rowFor(listed)}
								{@const selected = row.selected()}
								<div class={[ITEM, selected && 'bg-surface-hover']}>
									{@render detailsButton(row.entity, selected, true)}
									<div class="relative flex min-w-0 flex-1">
										<!-- Its name is kept whole while there is room for it: what it is gives way first. -->
										<button
											type="button"
											class={ROW}
											aria-current={selected ? 'true' : undefined}
											aria-keyshortcuts={editor.canEdit ? 'F2 Delete' : undefined}
											onclick={row.select}
											ondblclick={() => {
												row.center();
												resortNow();
											}}
											onkeydown={(event) => onRowKeyDown(event, row)}
										>
											<!--
												A mark after the name keeps its room. A long name is cut first, and its kind and
												length stay whole. When the name is cut, hovering the row shows the full text.
											-->
											<ClippedText text={row.note ? `${row.title}, ${row.note}` : row.title} cut={partCut}>
												{#snippet element({ reveal })}
													<span {@attach reveal} class="flex min-w-0 items-baseline gap-2">
														<span class="min-w-0 truncate font-medium">{row.title}</span>
														{#if row.note.length > 0}
															<span class="text-fg-muted shrink-0 text-xs tabular-nums">{row.note}</span>
														{/if}
													</span>
												{/snippet}
											</ClippedText>
											{@render nameMarks(row.hidden)}
										</button>
										{#if editor.canEdit}
											<div class={[ROW_ACTIONS, selected ? 'bg-surface-hover' : ROW_ACTIONS_GROUND]} data-row-actions>
												{@render actions(row, true)}
											</div>
										{/if}
									</div>
								</div>
							{/snippet}
						</WindowedRows>
					</section>
				{/each}
			</div>
		</div>
	</section>
	<DetailsPanel {editor} />
{/if}
