<!--
	The outline (PLAN D34): everything named on the map as a list, by kind, with the names
	that have nothing to hold on to first. It is how the map's content is reached without a
	pointer: a name is selected, changed, removed or pointed at another place from here. Where
	the world is only viewed it lists the same names, to select and bring into view, with
	nothing to change them by.
-->
<script lang="ts">
	import MapPinIcon from '@lucide/svelte/icons/map-pin';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NamedEntity } from '@map/doc';
	import { NAMED_TYPES } from '@map/engine';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { Editor } from './editor.svelte';
	import { capitalized, groupLabel, isPainted } from './names';
	import { toolLabel, toolPainting, toolsOf } from './tools';

	let { editor }: { editor: Editor } = $props();

	const UNPLACED_ID = 'unplaced';

	const byName = (a: NamedEntity, b: NamedEntity) =>
		a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1);
	const unplaced = $derived(editor.unplaced.toSorted(byName));
	const groups = $derived(
		NAMED_TYPES.map((type) => ({
			type,
			label: groupLabel(type, editor.content),
			entities: editor.entities
				.filter((entity) => entity.type === type && !editor.isUnplaced(entity))
				.toSorted(byName),
		})).filter(({ entities }) => entities.length > 0),
	);

	/** The tools that paint ground for a name in this world, as they are called there: "Area", "Realm". */
	const paintingTools = $derived(
		toolsOf('places', editor.content)
			.filter((tool) => tool.named)
			.map((tool) => toolLabel(tool, editor.content)),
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
</script>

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
						or paint one of your own with the {paintingTools.join(' or the ')} tool.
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
		</div>
	</section>
{/if}
