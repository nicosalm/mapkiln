<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SproutIcon from '@lucide/svelte/icons/sprout';
	import SquareDashedIcon from '@lucide/svelte/icons/square-dashed';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { WORLD_FILE_EXTENSION, WorldFileError } from '@map/doc';
	import { SITE } from '@map/shared';
	import { onMount } from 'svelte';
	import { type Entitlements, hasRoom, myEntitlements, quota } from '#lib/account/entitlements.js';
	import { TRASH_DAYS, WORLD_NAME_MAX_LENGTH } from '#lib/account/limits.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import PageHead from '#lib/components/site/page-head.svelte';
	import PageTabs from '#lib/components/site/page-tabs.svelte';
	import { WORLDS_PATH } from '#lib/components/site/site.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import ShareDialog from '#lib/editor/share-dialog.svelte';
	import { notify } from '#lib/notify.js';
	import { MENU_WIDTH, PAGE_COLUMN, UNAVAILABLE, WORLD_GRID } from '#lib/styles/surfaces.js';
	import { EYEBROW } from '#lib/styles/type.js';
	import { holdsSession } from '#lib/supabase/client.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { claims } from '#lib/worlds/claim.svelte.js';
	import {
		AT_WORLD_LIMIT,
		type CloudWorld,
		deleteCloudWorld,
		limitReached,
		listCloudWorlds,
		restoreCloudWorld,
		signedIn,
		trashCloudWorld,
	} from '#lib/worlds/cloud.js';
	import { keepWorlds, keptWorlds, type ListedWorlds } from '#lib/worlds/kept-worlds.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldPreviews } from '#lib/worlds/previews.svelte.js';
	import SharedWorlds from '#lib/worlds/shared-worlds.svelte';
	import { WorldSharing } from '#lib/worlds/sharing.svelte.js';
	import { sharingLine } from '#lib/worlds/sharing-line.js';
	import { protectStorage, startWorld } from '#lib/worlds/start.js';
	import { storageKept } from '#lib/worlds/storage.js';
	import TrashedWorldCard from '#lib/worlds/trashed-world-card.svelte';
	import WorldCard from '#lib/worlds/world-card.svelte';
	import { listWorlds, type WorldSummary } from '#lib/worlds/world-list.js';
	import { deleteWorld, exportWorld, importWorld, renameWorld, STARTER_OFFERED } from '#lib/worlds/worlds.js';
	import { goto, preloadCode } from '$app/navigation';
	import { page } from '$app/state';

	let worlds = $state.raw<WorldSummary[] | undefined>();
	/** For someone signed in: worlds others share with them, and their own in the trash. */
	let shared = $state.raw<CloudWorld[]>([]);
	let trash = $state.raw<CloudWorld[]>([]);
	/** The worlds listed are the account's, not this browser's. */
	let cloud = $state(false);
	/** The account's own worlds as Postgres lists them, for how each is shared. */
	let owned = $state.raw<Map<string, CloudWorld>>(new Map());
	/** What the account may do, where Postgres said: how many cloud worlds it may own. */
	let entitlements = $state.raw<Entitlements | undefined>();
	const worldsAllowed = $derived(cloud && entitlements ? quota(entitlements, 'maxWorlds') : null);
	/** A new world, or one imported, would be refused: the account owns as many as it may. */
	const atWorldLimit = $derived(
		cloud && entitlements !== undefined && !hasRoom(entitlements, 'maxWorlds', worlds?.length ?? 0),
	);
	let now = $state(Date.now());
	/** Whether the worlds have been listed since the page opened: the list kept from before may be out of date. */
	let listedAnew = $state(false);
	let renaming = $state.raw<WorldSummary>();
	let renameValue = $state('');
	let deleting = $state.raw<WorldSummary>();
	/** A world in the trash about to be deleted permanently, asked first. */
	let erasing = $state.raw<CloudWorld>();
	let fileInput = $state<HTMLInputElement>();
	/** Whether the browser has agreed to keep a guest's worlds; undefined where it cannot say (PLAN D100). */
	let kept = $state<boolean | undefined>();
	/**
	 * The trash is a view of this page with an address of its own, reached from the head while it
	 * holds anything: the same head, and under it the worlds in the trash in place of the others.
	 */
	const VIEW_PARAM = 'view';
	const TRASH_VIEW = 'trash';
	const TRASH_PATH = `${WORLDS_PATH}?${VIEW_PARAM}=${TRASH_VIEW}`;
	const trashAsked = $derived(page.url.searchParams.get(VIEW_PARAM) === TRASH_VIEW);
	const views = $derived([
		{ href: WORLDS_PATH, label: 'Worlds', current: !trashAsked },
		{ href: TRASH_PATH, label: 'Trash', current: trashAsked, count: { value: trash.length, unit: trash.length === 1 ? 'world' : 'worlds' } },
	]);

	// An empty trash has no view: its last world restored or deleted, or its address opened with nothing in it, leads back to the worlds.
	$effect(() => {
		if (trashAsked && listedAnew && trash.length === 0) void goto(WORLDS_PATH, { replace: true });
	});

	/** Each world's picture, for its card. */
	const previews = new WorldPreviews();
	/** Opens ahead of the click the world a card says is about to be opened. */
	const prefetcher = worldPrefetcher();
	const scheme = $derived(shownScheme());

	const summary = (world: CloudWorld): WorldSummary => ({
		id: world.id,
		name: world.name,
		createdAt: world.createdAt,
		updatedAt: world.updatedAt,
	});

	/** The thumbnails R2 holds of the account's own worlds, by world id: only an owner's are sent. */
	const thumbnailsOf = (all: readonly CloudWorld[]) =>
		new Map(all.flatMap((world) => (world.role === 'owner' && world.thumbnailKey ? [[world.id, world.thumbnailKey] as const] : [])));

	/** Shows the account's worlds as Postgres lists them: its own, those shared with it, and its trash. */
	function showCloud({ worlds: all, entitlements: held }: ListedWorlds) {
		entitlements = held;
		const mine = all.filter((world) => world.role === 'owner' && !world.deletedAt);
		owned = new Map(mine.map((world) => [world.id, world]));
		worlds = mine.map(summary);
		shared = all.filter((world) => world.role !== 'owner');
		trash = all.filter((world) => world.deletedAt !== undefined);
		cloud = true;
	}

	/**
	 * Lists the worlds anew. Each list is shown with its pictures read, so the cards and their
	 * pictures come in one frame.
	 */
	async function refresh() {
		const signedInTo = await signedIn();
		if (signedInTo) {
			const [all, held] = await Promise.all([
				listCloudWorlds(signedInTo.cloud.client),
				myEntitlements(signedInTo.cloud.client).catch(() => undefined),
			]);
			const listed = { worlds: all, entitlements: held };
			keepWorlds(signedInTo.account.id, listed);
			await previews.load(
				all.map((world) => world.id),
				thumbnailsOf(all),
			);
			showCloud(listed);
		} else {
			const [local, storage] = await Promise.all([listWorlds(), storageKept()]);
			await previews.load(
				local.map((world) => world.id),
				new Map(),
			);
			worlds = local;
			owned = new Map();
			entitlements = undefined;
			shared = [];
			trash = [];
			cloud = false;
			kept = storage;
		}
		now = Date.now();
		listedAnew = true;
	}

	// What this browser holds of the session is read now, where the root layout reads it once the page is up.
	accountSession.recall(holdsSession());
	/**
	 * The account's worlds as this browser last listed them, for the account the bar draws before
	 * the session is read: shown from the first frame, with their thumbnails from its cache, while
	 * they are listed anew (PLAN D124).
	 */
	const keptFor = (accountSession.account ?? accountSession.remembered)?.id;
	const listedBefore = keptFor ? keptWorlds(keptFor) : undefined;
	if (listedBefore) {
		showCloud(listedBefore);
		previews.showThumbnails(thumbnailsOf(listedBefore.worlds));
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
			if (limitReached(error) === 'maxWorlds') {
				notify.error(AT_WORLD_LIMIT.title, { description: AT_WORLD_LIMIT.description });
				return;
			}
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

	/** Makes a change to a world and lists the worlds again; says so where it could not be made. */
	async function change(apply: () => Promise<void>, failure: string): Promise<boolean> {
		try {
			await apply();
			await refresh();
			return true;
		} catch {
			notify.error(failure);
			return false;
		}
	}

	async function confirmRename(event: SubmitEvent) {
		event.preventDefault();
		if (!renaming) return;
		const { id } = renaming;
		if (await change(() => renameWorld(id, renameValue), 'Could not rename this world')) renaming = undefined;
	}

	async function confirmDelete() {
		if (!deleting) return;
		const { id, name } = deleting;
		const moved = await change(
			async () => {
				// A world made ready for opening is let go of first: its document must be closed to be deleted.
				await prefetcher.drop(id);
				const signedInTo = cloud ? await signedIn() : undefined;
				if (signedInTo) await trashCloudWorld(signedInTo.cloud.client, id);
				else await deleteWorld(id);
			},
			cloud ? 'Could not move this world to the trash' : 'Could not delete this world',
		);
		if (!moved) return;
		deleting = undefined;
		notify.success(cloud ? `Moved “${name}” to the trash` : `Deleted “${name}”`);
	}

	async function restore(world: CloudWorld) {
		const signedInTo = await signedIn();
		if (!signedInTo) return;
		const restored = await change(() => restoreCloudWorld(signedInTo.cloud.client, world.id), 'Could not restore this world');
		if (restored) notify.success(`Restored “${world.name}”`);
	}

	async function confirmErase() {
		if (!erasing) return;
		const { id, name } = erasing;
		const signedInTo = await signedIn();
		if (!signedInTo) return;
		const erased = await change(async () => {
			await deleteCloudWorld(signedInTo.cloud.client, id);
			// What this browser holds of the world goes too.
			await deleteWorld(id);
		}, 'Could not delete this world');
		if (!erased) return;
		erasing = undefined;
		notify.success(`Deleted “${name}” permanently`);
	}

	async function exportFromList(world: WorldSummary) {
		try {
			await exportWorld(world.id);
			await refresh();
			notify.success('Backup downloaded');
		} catch {
			notify.error('Could not export this world', {
				description: 'Open it and export from the editor to save what this browser has.',
			});
		}
	}

	onMount(() => {
		void refresh().then(prepareAhead);
		const stopListening = claims.onClaimed(() => void refresh());
		return () => {
			stopListening();
			previews.destroy();
			prefetcher.stopWaiting();
		};
	});

	/** The world whose share dialog is open, with what it reads and changes. */
	let sharing = $state.raw<{ name: string; state: WorldSharing } | undefined>();
	let shareOpen = $state(false);

	async function openShare(world: { id: string; name: string; role: CloudWorld['role'] }) {
		const signedInTo = await signedIn();
		if (!signedInTo) return;
		sharing = { name: world.name, state: new WorldSharing(signedInTo.cloud.client, world.id, world.role) };
		shareOpen = true;
	}

	// The cards say how each world is shared: read again once the dialog closes.
	$effect(() => {
		if (!shareOpen && sharing) void refresh();
	});
</script>

{#snippet limited(label: string, variant: 'default' | 'outline', Icon: typeof PlusIcon, onpress: () => void)}
	<Tooltip.Root disabled={!atWorldLimit}>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					{variant}
					aria-disabled={atWorldLimit ? 'true' : undefined}
					class={UNAVAILABLE}
					onclick={() => {
						if (!atWorldLimit) onpress();
					}}
				>
					<Icon />
					{label}
				</Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="bottom">{AT_WORLD_LIMIT.title}. {AT_WORLD_LIMIT.description}</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

<!-- New world: a menu of what it may begin with (PLAN D94), where there is more than a blank world to begin with. -->
{#snippet newWorld(align: 'end' | 'center')}
	{#if STARTER_OFFERED && !atWorldLimit}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props}>
						<PlusIcon />
						New world
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content {align} class={MENU_WIDTH}>
				<DropdownMenu.Item onSelect={() => void startWorld('blank')}><SquareDashedIcon />Blank world</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => void startWorld('starter')}><SproutIcon />Starter continent</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		{@render limited('New world', 'default', PlusIcon, () => void startWorld())}
	{/if}
{/snippet}

<svelte:head>
	<title>Your worlds · {SITE.name}</title>
</svelte:head>

<PageHead title="Your worlds">
	{#snippet actions()}
		{#if trash.length > 0}
			<PageTabs label="Views" tabs={views} />
		{/if}
		<!-- A phone cannot use the editor, so the page there makes no world. -->
		<div class="flex items-center gap-2 max-sm:hidden">
			{@render limited('Import', 'outline', UploadIcon, () => fileInput?.click())}
			{@render newWorld('end')}
		</div>
	{/snippet}
</PageHead>
<!-- The page's column holds one view at a time: the trash's worlds, or one's own and those shared. -->
<div class={PAGE_COLUMN}>
	{#if trashAsked}
		<section aria-label="Trash">
			<ul class={WORLD_GRID} aria-label="Worlds in the trash">
				{#each trash as world (world.id)}
					<li>
						<TrashedWorldCard
							{world}
							{now}
							preview={previews.shown.get(world.id)?.[scheme]}
							onrestore={() => void restore(world)}
							onerase={() => (erasing = world)}
						/>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<div class="flex min-w-0 flex-col gap-8">
			<section aria-label="Yours" class="flex flex-col gap-3">
				<!-- The page is named for these worlds: they are headed only where others' stand below them. -->
				{#if shared.length > 0}
					<h2 class="text-fg-muted {EYEBROW}">Yours</h2>
				{/if}
				<input
					bind:this={fileInput}
					type="file"
					accept={WORLD_FILE_EXTENSION}
					class="hidden"
					onchange={onFileChosen}
					aria-label="Import a world file"
				/>

				{#if accountSession.status === 'guest'}
					<p class="text-fg-muted text-sm">
						These worlds are kept only in this browser. <a class="text-fg underline underline-offset-2" href={signInHref(page.url)}>Sign in</a> to keep them in
						your account and share them.
						{#if kept === false && worlds && worlds.length > 0}
							This browser has not agreed to keep the site’s storage, so it may clear them: export a backup from a world’s menu.
						{/if}
					</p>
				{/if}
				{#if claims.running}
					<p class="text-fg-muted text-sm" role="status">
						Moving the worlds from this browser to your account, {claims.remaining} left.
					</p>
				{:else if claims.failed > 0}
					<p class="text-danger-text text-sm" role="status">
						{claims.failed === 1 ? 'A world' : `${claims.failed} worlds`} could not be moved to your account yet. They stay in this browser and are tried again on your next visit.
					</p>
				{/if}

				{#if worlds === undefined}
					<div class="h-24" aria-busy="true"></div>
				{:else if worlds.length === 0}
					<div class="bg-surface-raised flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
						<p class="text-sm font-medium">No worlds yet</p>
						<!-- A phone cannot use the editor, so the page there makes no world. -->
						<div class="max-sm:hidden">{@render newWorld('center')}</div>
						<p class="text-fg-muted text-sm sm:hidden">The editor needs a larger screen and a mouse or pen.</p>
					</div>
				{:else}
					<ul class={WORLD_GRID} aria-label="Worlds">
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
									{cloud}
									sharingLine={owned.has(world.id) ? sharingLine(owned.get(world.id) as CloudWorld) : undefined}
									onshare={owned.has(world.id) ? () => void openShare({ ...world, role: 'owner' }) : undefined}
								/>
							</li>
						{/each}
					</ul>
				{/if}
				{#if worldsAllowed !== null}
					<p class="text-fg-muted flex gap-3 text-xs">
						<span class="tabular-nums">{worlds?.length ?? 0} of {worldsAllowed} cloud worlds</span>
						<a class="text-fg underline underline-offset-2" href="/pricing">See pricing</a>
					</p>
				{/if}
			</section>
			<SharedWorlds
				worlds={shared}
				{now}
				previews={previews.shown}
				{scheme}
				onrest={(id) => prefetcher.rest(id)}
				onleave={(id) => prefetcher.leave(id)}
				onpress={(id) => void prefetcher.prepare(id)}
				onrename={(world) => startRename(summary(world))}
				onexport={(world) => exportFromList(summary(world))}
				onshare={(world) => void openShare(world)}
			/>
		</div>
	{/if}
</div>

{#if sharing}
	<ShareDialog
		bind:open={shareOpen}
		worldName={sharing.name}
		sharing={sharing.state}
		selfId={accountSession.account?.id ?? ''}
		onleft={() => void refresh()}
	/>
{/if}

<Dialog.Root open={renaming !== undefined} onOpenChange={closeRenameUnless}>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={confirmRename} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Rename world</Dialog.Title>
			</Dialog.Header>
			<Input bind:value={renameValue} aria-label="World name" maxlength={WORLD_NAME_MAX_LENGTH} />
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
			<AlertDialog.Title>{cloud ? 'Move' : 'Delete'} “{deleting?.name}”{cloud ? ' to the trash' : ''}?</AlertDialog.Title>
			<AlertDialog.Description>
				{#if cloud}
					Nobody can open it while it is in the trash, including the people you shared it with. You can restore it for {TRASH_DAYS} days. After that it is deleted permanently.
				{:else}
					This removes the world from this browser and can't be undone. Export a backup first if you might want it later.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action class="bg-destructive text-fg-on-accent hover:bg-destructive/90" onclick={confirmDelete}>
				{cloud ? 'Move to trash' : 'Delete'}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<AlertDialog.Root
	open={erasing !== undefined}
	onOpenChange={(open) => {
		if (!open) erasing = undefined;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete “{erasing?.name}” permanently?</AlertDialog.Title>
			<AlertDialog.Description>The world and its versions are deleted for everyone it was shared with. This cannot be undone.</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action class="bg-destructive text-fg-on-accent hover:bg-destructive/90" onclick={confirmErase}>Delete permanently</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
