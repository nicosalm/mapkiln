<!--
	The outline (PLAN D34): everything named on the map as a list, by kind, with the names
	that have nothing to hold on to first. It is how the map's content is reached without a
	pointer: a name is selected, changed, removed or pointed at another place from here. Where
	the world is only viewed it lists the same names, to select and bring into view, with
	nothing to change them by. Routes have no names: they are listed after the names, each told
	by the settlements it runs between and by how long it is, to select, bring into view and
	remove.
-->
<script lang="ts">
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import MapPinIcon from '@lucide/svelte/icons/map-pin';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ShrinkIcon from '@lucide/svelte/icons/shrink';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NamedEntity } from '@map/doc';
	import { NAMED_TYPES } from '@map/engine';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor, RouteListing } from './editor.svelte';
	import { capitalized, groupLabel, isLine, isPainted } from './names';
	import { formatDistance } from './scale';
	import { toolLabel, toolPainting, toolsOf } from './tools';

	let { editor }: { editor: Editor } = $props();

	const UNPLACED_ID = 'unplaced';
	const ROUTES_ID = 'routes';

	const byName = (a: NamedEntity, b: NamedEntity) =>
		a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1);
	const unplaced = $derived(editor.unplaced.toSorted(byName));
	// Roads are listed with the routes, by their names where they have them.
	const groups = $derived(
		NAMED_TYPES.filter((type) => !isLine(type)).map((type) => ({
			type,
			label: groupLabel(type, editor.content),
			entities: editor.entities
				.filter((entity) => entity.type === type && !editor.isUnplaced(entity))
				.toSorted(byName),
		})).filter(({ entities }) => entities.length > 0),
	);

	const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
	/** Routes told by settlements first, by what they are told by; then the rest, the longest first. */
	const byTitle = (a: RouteListing, b: RouteListing) => {
		if (a.title !== undefined && b.title !== undefined) return text(a.title, b.title) || text(a.id, b.id);
		if (a.title !== undefined || b.title !== undefined) return a.title === undefined ? 1 : -1;
		return text(a.label, b.label) || (b.lengthM ?? 0) - (a.lengthM ?? 0) || text(a.id, b.id);
	};
	const routes = $derived(editor.routeListings.toSorted(byTitle));

	/** What a route is beside what it is told by: its class where that does not head the row, and its length. */
	function noteOf({ title, label, lengthM }: RouteListing): string {
		const length = lengthM === undefined ? [] : [formatDistance(lengthM)];
		return [...(title === undefined ? [] : [label]), ...length].join(', ');
	}

	/** What a route is called where a control acts on it. */
	function spoken(route: RouteListing): string {
		const note = route.title ?? noteOf(route);
		return note.length > 0 ? `the ${route.noun}: ${note}` : `the ${route.noun}`;
	}

	/** What the keyboard does to the route whose row it is on, beyond pressing its buttons. */
	function onRouteKeyDown(event: KeyboardEvent, id: string): void {
		if (event.target !== event.currentTarget || !editor.canEdit) return;
		if (event.key === 'F2') {
			event.preventDefault();
			editor.renameRoute(id);
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			editor.removeRoute(id);
		}
	}

	/** What the button that names a road says: it renames one that has a name. */
	function namingLabel(route: RouteListing): string {
		return route.named ? `Rename ${route.title}` : `Name ${spoken(route)}`;
	}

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

	/** What the keyboard does to the name whose row it is on, beyond pressing its buttons. */
	function onRowKeyDown(event: KeyboardEvent, entity: NamedEntity): void {
		if (event.target !== event.currentTarget || !editor.canEdit) return;
		if (event.key === 'F2') {
			event.preventDefault();
			editor.rename(entity.id);
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			editor.removeName(entity.id);
		}
	}

	/** What a mark beside a name says: under the pointer, and to a screen reader in its row's name. */
	const NAME_HIDDEN = 'name hidden';
	const NO_ROOM = 'no room on the map';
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

{#snippet actions(entity: NamedEntity)}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={`Rename ${entity.name}`}
		onclick={() => {
			editor.reveal(entity.id);
			editor.rename(entity.id);
		}}
	>
		<PencilIcon />
	</Button>
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={`Remove the name ${entity.name}`}
		onclick={() => editor.removeName(entity.id)}
	>
		<Trash2Icon />
	</Button>
{/snippet}

{#if editor.outlineOpen}
	<section
		aria-label="Outline"
		class="bg-surface-raised absolute top-3 right-3 bottom-16 flex w-72 flex-col overflow-hidden rounded-lg border shadow-md"
	>
		<div class="flex items-center justify-between border-b py-1 pr-1 pl-3">
			<h2 class="text-sm font-semibold">Outline</h2>
			<Button variant="ghost" size="icon" aria-label="Close outline" onclick={() => (editor.outlineOpen = false)}>
				<XIcon />
			</Button>
		</div>
		<div class="flex flex-col gap-5 overflow-y-auto p-3">
			{#if editor.entities.length === 0}
				<p class="text-fg-muted text-sm">
					{#if editor.canEdit}
						Nothing is named yet. Click a land, a sea, a lake, a range, a forest or a river on the map and type its name,
						or put something of your own there with {namingTools} tool.
					{:else}
						Nothing is named yet. Names are given in Places.
					{/if}
				</p>
			{/if}
			{#if unplaced.length > 0}
				<section aria-labelledby={`outline-${UNPLACED_ID}`} class="flex flex-col gap-2">
					<h3 id={`outline-${UNPLACED_ID}`} class="text-fg-muted text-xs font-semibold tracking-wide uppercase">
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
							<li class="flex flex-col gap-1 rounded-md border p-2" data-entity={entity.id}>
								<span class="text-sm font-medium">{entity.name}</span>
								<span class="text-fg-muted text-xs">
									No {editor.nounOfEntity(entity)} where it was.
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
										{@render actions(entity)}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#each groups as group (group.type)}
				<section aria-labelledby={`outline-${group.type}`} class="flex flex-col gap-1">
					<h3 id={`outline-${group.type}`} class="text-fg-muted text-xs font-semibold tracking-wide uppercase">
						{group.label}
					</h3>
					<ul class="flex flex-col">
						{#each group.entities as entity (entity.id)}
							<li
								class={[
									'group/row flex items-center gap-1 rounded-md pr-1',
									entity.id === editor.selectedId && 'bg-surface-hover',
								]}
								data-entity={entity.id}
							>
								<button
									type="button"
									class="hover:bg-surface-hover focus-visible:ring-ring/50 flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-3"
									aria-current={entity.id === editor.selectedId ? 'true' : undefined}
									aria-keyshortcuts={editor.canEdit ? 'F2 Delete' : undefined}
									onclick={() => editor.reveal(entity.id)}
									onkeydown={(event) => onRowKeyDown(event, entity)}
								>
									<span class="truncate font-medium">{entity.name}</span>
									<span class="text-fg-muted shrink-0 text-xs">
										{capitalized(editor.nounOfEntity(entity))}
									</span>
									{@render nameMarks(entity.id)}
								</button>
								{#if editor.canEdit}
									<div
										class="flex opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100"
									>
										{@render actions(entity)}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/each}
			{#if routes.length > 0}
				<section aria-labelledby={`outline-${ROUTES_ID}`} class="flex flex-col gap-1">
					<h3 id={`outline-${ROUTES_ID}`} class="text-fg-muted text-xs font-semibold tracking-wide uppercase">
						{capitalized(editor.content.routes.plural)}
					</h3>
					<ul class="flex flex-col">
						{#each routes as route (route.id)}
							{@const note = noteOf(route)}
							<li
								class={[
									'group/row flex items-center gap-1 rounded-md pr-1',
									route.id === editor.selectedRouteId && 'bg-surface-hover',
								]}
								data-route={route.id}
							>
								<button
									type="button"
									class="hover:bg-surface-hover focus-visible:ring-ring/50 flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-3"
									aria-current={route.id === editor.selectedRouteId ? 'true' : undefined}
									aria-keyshortcuts={editor.canEdit ? 'F2 Delete' : undefined}
									onclick={() => editor.revealRoute(route.id)}
									onkeydown={(event) => onRouteKeyDown(event, route.id)}
								>
									<span class="truncate font-medium">{route.title ?? route.label}</span>
									{#if note.length > 0}
										<span class="text-fg-muted shrink-0 text-xs tabular-nums">{note}</span>
									{/if}
									{@render nameMarks(route.entityId)}
								</button>
								{#if editor.canEdit}
									<div class="flex opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100">
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={namingLabel(route)}
											onclick={() => {
												editor.revealRoute(route.id);
												editor.renameRoute(route.id);
											}}
										>
											<PencilIcon />
										</Button>
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={`Remove ${spoken(route)}`}
											onclick={() => editor.removeRoute(route.id)}
										>
											<Trash2Icon />
										</Button>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</section>
{/if}
