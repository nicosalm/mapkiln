<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { WORLD_FILE_EXTENSION, WorldFileError } from '@map/doc';
	import { SITE } from '@map/shared';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { MOCK_M5 } from '#lib/account/mock-collab.js';
	import ShareDialog from '#lib/components/mock/share-dialog.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { notify } from '#lib/notify.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldPreviews } from '#lib/worlds/previews.svelte.js';
	import SharedWorlds from '#lib/worlds/shared-worlds.svelte';
	import { protectStorage, startWorld } from '#lib/worlds/start.js';
	import WorldCard from '#lib/worlds/world-card.svelte';
	import { listWorlds, type WorldSummary } from '#lib/worlds/world-list.js';
	import { deleteWorld, exportWorld, importWorld, renameWorld } from '#lib/worlds/worlds.js';
	import { preloadCode } from '$app/navigation';

	let worlds = $state.raw<WorldSummary[] | undefined>();
	let now = $state(Date.now());
	let renaming = $state.raw<WorldSummary>();
	let renameValue = $state('');
	let deleting = $state.raw<WorldSummary>();
	let fileInput = $state<HTMLInputElement>();
	/** Each world's picture, for its card. */
	const previews = new WorldPreviews();
	/** Opens ahead of the click the world a card says is about to be opened. */
	const prefetcher = worldPrefetcher();
	const scheme = $derived(mode.current ?? 'light');

	async function refresh() {
		worlds = await listWorlds();
		now = Date.now();
		await previews.load(worlds.map((world) => world.id));
	}

	/**
	 * Before any card is meant: the editor's code is fetched, and the world edited last, the
	 * likeliest to be opened, is made ready.
	 */
	function prepareAhead() {
		const [latest] = worlds ?? [];
		if (!latest) return;
		void preloadCode('/w/[id]');
		prefetcher.whenIdle(latest.id);
	}

	async function onFileChosen(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		try {
			await importWorld(file);
			await refresh();
			notify.success(`Imported “${file.name.replace(WORLD_FILE_EXTENSION, '')}”`);
			void protectStorage();
		} catch (error) {
			notify.error('Could not import that file', {
				description: error instanceof WorldFileError ? error.message : 'It may be damaged or not a world file.',
			});
		}
	}

	function closeRenameUnless(open: boolean) {
		if (!open) renaming = undefined;
	}

	function closeDeleteUnless(open: boolean) {
		if (!open) deleting = undefined;
	}

	function startRename(world: WorldSummary) {
		renaming = world;
		renameValue = world.name;
	}

	async function confirmRename(event: SubmitEvent) {
		event.preventDefault();
		if (!renaming) return;
		await renameWorld(renaming.id, renameValue);
		renaming = undefined;
		await refresh();
	}

	async function confirmDelete() {
		if (!deleting) return;
		const name = deleting.name;
		// A world made ready for opening is let go of first: its document must be closed to be deleted.
		await prefetcher.drop(deleting.id);
		await deleteWorld(deleting.id);
		deleting = undefined;
		await refresh();
		notify.success(`Deleted “${name}”`);
	}

	async function exportFromList(world: WorldSummary) {
		try {
			await exportWorld(world.id);
			await refresh();
			notify.success('Backup downloaded');
		} catch {
			notify.error('Could not export this world');
		}
	}

	onMount(() => {
		void refresh().then(prepareAhead);
		return () => {
			previews.destroy();
			prefetcher.stopWaiting();
		};
	});

	/** Sharing as R1 will show it on cards, cycled through the mock's three settings (PLAN D41, D86). */
	const MOCK_SHARING = [
		{ sharing: 'Listed in the gallery, 14 votes', people: 3 },
		{ sharing: 'Anyone with the link', people: 1 },
		{ sharing: 'Private', people: 2 },
	];
	let sharing = $state<WorldSummary | undefined>();
	let shareOpen = $state(false);

	function openShare(world: WorldSummary) {
		sharing = world;
		shareOpen = true;
	}
</script>

<svelte:head>
	<title>Your worlds · {SITE.name}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-10">
	<h1 class="sr-only">Worlds</h1>
	<section aria-labelledby="your-worlds" class="flex flex-col gap-6">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div class="flex flex-col gap-1">
				<h2 id="your-worlds" class="text-3xl font-semibold tracking-tight">Your worlds</h2>
				<TodoNote inline class="text-sm">2 of 3 cloud worlds on the free plan, with See pricing (D87, D99; M5, M6b).</TodoNote>
			</div>
			<div class="flex gap-2">
				<Button variant="outline" onclick={() => fileInput?.click()}>
					<UploadIcon />
					Import
				</Button>
				<Button onclick={startWorld}>
					<PlusIcon />
					New world
				</Button>
			</div>
			<input
				bind:this={fileInput}
				type="file"
				accept={WORLD_FILE_EXTENSION}
				class="hidden"
				onchange={onFileChosen}
				aria-label="Import a world file"
			/>
		</div>

		<TodoNote>New world opens a menu: Blank world, or Starter continent, generated by rules from a seed (D94; M6b).</TodoNote>
		<TodoNote>
			Guests only (D100, Flows; M5): “These worlds are kept only in this browser. Sign up to keep them in the cloud and share
			them.” with Sign up. Where the browser has not agreed to keep the site's storage, a line saying so, with Export.
		</TodoNote>

		{#if worlds === undefined}
			<div class="h-24" aria-busy="true"></div>
		{:else if worlds.length === 0}
			<div class="bg-surface flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
				<p class="font-medium">No worlds yet</p>
				<p class="text-fg-muted max-w-sm text-sm">Start a new world and paint your first coastline, or import a .world backup.</p>
				<Button onclick={startWorld}>
					<PlusIcon />
					New world
				</Button>
			</div>
		{:else}
			<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Worlds">
				{#each worlds as world, i (world.id)}
					<li>
						<WorldCard
							{world}
							{now}
							preview={previews.shown.get(world.id)?.[scheme]}
							onrest={() => prefetcher.rest(world.id)}
							onleave={() => prefetcher.leave(world.id)}
							onpress={() => void prefetcher.prepare(world.id)}
							onrename={() => startRename(world)}
							onexport={() => exportFromList(world)}
							ondelete={() => (deleting = world)}
							mock={MOCK_M5 ? MOCK_SHARING[i % MOCK_SHARING.length] : undefined}
							onshare={MOCK_M5 ? () => openShare(world) : undefined}
						/>
					</li>
				{/each}
			</ul>
			<TodoNote>Mock on each card (M5, M6b): how it is shared and who is in it, and Share in its menu. Delete becomes Move to trash.</TodoNote>
		{/if}
	</section>
	<SharedWorlds />
	<p class="text-danger-text border-t pt-6 text-sm">
		1 world in the trash. Worlds in the trash are deleted for good after 30 days. Open trash (mock, M5).
	</p>
</div>

{#if MOCK_M5}
	<ShareDialog bind:open={shareOpen} worldName={sharing?.name ?? ''} />
{/if}

<Dialog.Root open={renaming !== undefined} onOpenChange={closeRenameUnless}>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={confirmRename} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Rename world</Dialog.Title>
			</Dialog.Header>
			<Input bind:value={renameValue} aria-label="World name" />
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (renaming = undefined)}>Cancel</Button>
				<Button type="submit">Save</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<AlertDialog.Root open={deleting !== undefined} onOpenChange={closeDeleteUnless}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete “{deleting?.name}”?</AlertDialog.Title>
			<AlertDialog.Description>
				This removes the world from this browser and can't be undone. Export a backup first if you might want it later.
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action class="bg-destructive text-fg-on-accent hover:bg-destructive/90" onclick={confirmDelete}>Delete</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
