<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { WORLD_FILE_EXTENSION, WorldFileError } from '@map/doc';
	import { SITE } from '@map/shared';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import Wordmark from '#lib/components/brand/wordmark.svelte';
	import ThemeMenu from '#lib/components/theme-menu.svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { notify } from '#lib/notify.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldPreviews } from '#lib/worlds/previews.svelte.js';
	import SharedWorlds from '#lib/worlds/shared-worlds.svelte';
	import { requestPersistentStorage } from '#lib/worlds/storage.js';
	import WorldCard from '#lib/worlds/world-card.svelte';
	import { listWorlds, type WorldSummary } from '#lib/worlds/world-list.js';
	import { createWorld, deleteWorld, exportWorld, importWorld, renameWorld } from '#lib/worlds/worlds.js';
	import { goto, preloadCode } from '$app/navigation';

	const STORAGE_NOTICE_KEY = 'mapkiln:storage-notice-shown';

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

	/** Explains once that guest worlds live only in this browser. */
	async function protectStorage() {
		const result = await requestPersistentStorage();
		let shown = false;
		try {
			shown = localStorage.getItem(STORAGE_NOTICE_KEY) !== null;
			localStorage.setItem(STORAGE_NOTICE_KEY, 'yes');
		} catch {
			shown = false;
		}
		if (!shown && result !== 'persisted') {
			notify.info('Worlds are saved in this browser', {
				description: 'Export a backup from a world’s menu to keep a copy elsewhere.',
			});
		}
	}

	async function create() {
		const id = await createWorld();
		void protectStorage();
		await goto(`/w/${id}`);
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
</script>

<svelte:head>
	<title>Your worlds · {SITE.name}</title>
</svelte:head>

<div class="flex h-full flex-col">
	<header class="flex h-12 shrink-0 items-center justify-between gap-3 border-b px-3">
		<div class="flex min-w-0 items-center gap-3">
			<a href="/" class="group/brand focus-visible:ring-focus-ring/50 shrink-0 rounded-sm outline-none focus-visible:ring-3">
				<Wordmark class="h-5 w-auto" />
			</a>
			<p class="text-fg-muted min-w-0 truncate text-sm">{SITE.tagline}</p>
		</div>
		<ThemeMenu />
	</header>

	<main class="bg-surface-sunken flex-1 overflow-y-auto">
		<div class="mx-auto flex max-w-5xl flex-col gap-12 px-6 py-10">
			<h1 class="sr-only">Worlds</h1>
			<section aria-labelledby="your-worlds" class="flex flex-col gap-6">
				<div class="flex flex-wrap items-end justify-between gap-4">
					<div class="flex flex-col gap-1">
						<h2 id="your-worlds" class="text-xl font-semibold tracking-tight">Your worlds</h2>
						<p class="text-fg-muted text-sm">Saved in this browser.</p>
					</div>
					<div class="flex gap-2">
						<Button variant="outline" onclick={() => fileInput?.click()}>
							<UploadIcon />
							Import
						</Button>
						<Button onclick={create}>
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

				{#if worlds === undefined}
					<div class="h-24" aria-busy="true"></div>
				{:else if worlds.length === 0}
					<div class="bg-surface-raised flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
						<p class="font-medium">No worlds yet</p>
						<p class="text-fg-muted max-w-sm text-sm">Start a new world and paint your first coastline, or import a .world backup.</p>
						<Button onclick={create}>
							<PlusIcon />
							New world
						</Button>
					</div>
				{:else}
					<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Worlds">
						{#each worlds as world (world.id)}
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
								/>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
			<SharedWorlds />
		</div>
	</main>
</div>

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
