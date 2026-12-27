<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SproutIcon from '@lucide/svelte/icons/sprout';
	import SquareDashedIcon from '@lucide/svelte/icons/square-dashed';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { WORLD_FILE_EXTENSION, WorldFileError } from '@map/doc';
	import { onMount } from 'svelte';
	import { type Entitlements, hasRoom, holdsEveryFeature, myEntitlements, quota } from '#lib/account/entitlements.js';
	import { TRASH_DAYS, WORLD_NAME_MAX_LENGTH } from '#lib/account/limits.js';
	import { heldRows } from '#lib/account/plan.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { tellsOfEnd } from '#lib/billing/ended.js';
	import { CHECKOUT_DONE, CHECKOUT_PARAM } from '#lib/billing/supporter.js';
	import SupporterEnded from '#lib/billing/supporter-ended.svelte';
	import SupporterThanks from '#lib/billing/supporter-thanks.svelte';
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { ISLAND } from '#lib/components/brand/scenes/island.js';
	import Busy from '#lib/components/busy.svelte';
	import PageHead from '#lib/components/site/page-head.svelte';
	import PageTabs from '#lib/components/site/page-tabs.svelte';
	import {
		EDITOR_FITS_QUERY,
		PRICING_PATH,
		tabTitle,
		WORLDS_PATH,
	} from '#lib/components/site/site.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import ShareDialog from '#lib/editor/share-dialog.svelte';
	import { notify } from '#lib/notify.js';
	import { MENU_WIDTH, PAGE_COLUMN, UNAVAILABLE, WORLD_GRID } from '#lib/styles/surfaces.js';
	import { TEXT_LINK } from '#lib/styles/type.js';
	import { holdsSession, supabase } from '#lib/supabase/client.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { claimNotice, claims } from '#lib/worlds/claim.svelte.js';
	import {
		type CloudWorld,
		cloudContext,
		deleteCloudWorld,
		listCloudWorlds,
		newWorldRefusal,
		restoreCloudWorld,
		signedIn,
		supporterHoldsMore,
		trashCloudWorld,
		worldLimitNotice,
	} from '#lib/worlds/cloud.js';
	import { keepWorlds, keptWorlds, type ListedWorlds } from '#lib/worlds/kept-worlds.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldPreviews } from '#lib/worlds/previews.svelte.js';
	import SharedWorlds from '#lib/worlds/shared-worlds.svelte';
	import { WorldSharing } from '#lib/worlds/sharing.svelte.js';
	import { protectStorage } from '#lib/worlds/start.js';
	import { prepareStart, START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
	import { START_LABELS } from '#lib/worlds/start-labels.js';
	import { storageKept } from '#lib/worlds/storage.js';
	import TrashedWorldCard from '#lib/worlds/trashed-world-card.svelte';
	import WorldCard from '#lib/worlds/world-card.svelte';
	import { WorldChanges } from '#lib/worlds/world-changes.svelte.js';
	import { holdsWorlds, listWorlds, type WorldSummary } from '#lib/worlds/world-list.js';
	import { deleteWorld, exportWorld, importWorld, renameWorld, STARTER_OFFERED } from '#lib/worlds/worlds.js';
	import { goto, preloadCode } from '$app/navigation';
	import { page } from '$app/state';

	/** Where the list says something in place of worlds: none yet, or none that could be listed. */
	const EMPTY_STATE = 'bg-surface-raised flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center';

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
	const limitNotice = $derived(worldLimitNotice(entitlements));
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

	/** Someone back from Stripe's checkout, having paid, is thanked over their worlds until they close it (PLAN D162). */
	const paid = $derived(page.url.searchParams.get(CHECKOUT_PARAM) === CHECKOUT_DONE && accountSession.status !== 'guest');

	/** Someone whose Supporter has ended is told once what they keep. */
	let ended = $state(false);

	async function tellIfEnded() {
		// Someone just back from the checkout may not have their new subscription yet.
		if (paid || !supporterHoldsMore(entitlements)) return;
		const signedInTo = await signedIn();
		if (!signedInTo) return;
		ended = tellsOfEnd(signedInTo.account.id, await heldRows(signedInTo.cloud.client), Date.now());
	}

	/** Whether there are worlds to list. Until the list is read, a guest's browser can say, and an account's cannot. */
	const hasWorlds = $derived(worlds ? worlds.length > 0 : accountSession.status === 'guest' && holdsWorlds());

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

	/** How many lists have been asked for: only the newest is shown, in whatever order they arrive. */
	let listings = 0;
	/** The worlds could not be listed, and none listed before are there to show. */
	let listFailed = $state(false);

	/**
	 * Lists the worlds anew. Each list is shown with its pictures read, so the cards and their
	 * pictures come in one frame.
	 */
	async function refresh() {
		listings += 1;
		const asked = listings;
		const signedInTo = await signedIn();
		if (signedInTo) {
			const [all, held] = await Promise.all([
				listCloudWorlds(signedInTo.cloud.client),
				myEntitlements(signedInTo.cloud.client).catch(() => undefined),
			]);
			const listed = { worlds: all, entitlements: held };
			await previews.load(
				all.map((world) => world.id),
				thumbnailsOf(all),
			);
			if (asked !== listings) return;
			keepWorlds(signedInTo.account.id, listed);
			showCloud(listed);
		} else {
			const [local, storage] = await Promise.all([listWorlds(), storageKept()]);
			await previews.load(
				local.map((world) => world.id),
				new Map(),
			);
			if (asked !== listings) return;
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
		listFailed = false;
	}

	const claimed = $derived(claimNotice(claims, accountSession.status === 'signed-in'));

	/** Sends the worlds still in this browser to the account again. */
	function retryClaims(): void {
		const context = cloudContext();
		if (context) void claims.claimAll(context);
	}

	/** Lists the worlds again; a list that cannot be read leaves the last one shown. */
	function relist(): Promise<void> {
		return refresh().catch((error: unknown) => {
			console.error('Listing the worlds failed', error);
			if (worlds === undefined) listFailed = true;
		});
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
	 * likeliest to be opened, is made ready. Where there is none, what is likeliest is a new one,
	 * which a phone does not start.
	 */
	function prepareAhead() {
		const [latest] = worlds ?? [];
		if (!latest) {
			if (matchMedia(EDITOR_FITS_QUERY).matches) prepareStart();
			return;
		}
		void preloadCode('/w/[id]');
		prefetcher.whenIdle(latest.id);
	}

	/** Whether a world file is being imported. */
	let importing = $state(false);

	async function onFileChosen(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || importing) return;
		importing = true;
		try {
			await importWorld(file);
			await relist();
			notify.success(`Imported “${file.name.replace(WORLD_FILE_EXTENSION, '')}”`);
			void protectStorage();
		} catch (error) {
			const refusal = newWorldRefusal(error, entitlements);
			if (refusal) {
				notify.error(refusal.title, { description: refusal.description });
				return;
			}
			notify.error('Could not import that file', {
				description: error instanceof WorldFileError ? error.message : 'It may be damaged or not a world file.',
			});
		} finally {
			importing = false;
		}
	}

	// A dialog stays open while what it asked for is under way.
	function closeRenameUnless(open: boolean) {
		if (!open && !changes.busy) renaming = undefined;
	}

	function closeDeleteUnless(open: boolean) {
		if (!open && !changes.busy) deleting = undefined;
	}

	function startRename(world: WorldSummary) {
		renaming = world;
		renameValue = world.name;
	}

	const changes = new WorldChanges(refresh, () => entitlements);

	async function confirmRename(event: SubmitEvent) {
		event.preventDefault();
		if (!renaming) return;
		const { id } = renaming;
		if (await changes.run(() => renameWorld(id, renameValue), 'Could not rename this world')) renaming = undefined;
	}

	async function confirmDelete() {
		if (!deleting) return;
		const { id, name } = deleting;
		const moved = await changes.run(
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
		const restored = await changes.run(() => restoreCloudWorld(signedInTo.cloud.client, world.id), 'Could not restore this world');
		if (restored) notify.success(`Restored “${world.name}”`);
	}

	async function confirmErase() {
		if (!erasing) return;
		const { id, name } = erasing;
		const signedInTo = await signedIn();
		if (!signedInTo) return;
		const erased = await changes.run(async () => {
			await deleteCloudWorld(signedInTo.cloud.client, id);
			// What this browser holds of the world goes too.
			await deleteWorld(id);
		}, 'Could not delete this world');
		if (!erased) return;
		erasing = undefined;
		notify.success(`Deleted “${name}” permanently`);
	}

	/** The world whose backup is being made from its card: one at a time, its card saying so. */
	let exporting = $state<string>();

	async function exportFromList(world: WorldSummary) {
		if (exporting) return;
		exporting = world.id;
		try {
			await exportWorld(world.id);
		} catch {
			notify.error('Could not export this world', {
				description: 'Open the world and export it from the editor.',
			});
			return;
		} finally {
			exporting = undefined;
		}
		notify.success('Backup downloaded');
		// The card says when the world was last backed up.
		void relist();
	}

	onMount(() => {
		void relist().then(() => {
			prepareAhead();
			tellIfEnded().catch(() => undefined);
		});
		const stopListening = claims.onClaimed(() => void relist());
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
		if (!shareOpen && sharing) void relist();
	});
</script>

{#snippet limited(label: string, variant: 'default' | 'outline', Icon: typeof PlusIcon, onpress: () => void, busy?: string)}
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
					{#if busy}<Busy>{busy}</Busy>{:else}{label}{/if}
				</Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="bottom">{limitNotice.title}. {limitNotice.description}</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

<!-- New world: a menu of what it may begin with (PLAN D94), where there is more than a blank world to begin with. -->
{#snippet newWorld(align: 'end' | 'center')}
	{#if STARTER_OFFERED && !atWorldLimit}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...START_AHEAD} {...props}>
						<PlusIcon />
						{#if starting.now}<Busy>Starting</Busy>{:else}New world{/if}
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content {align} class={MENU_WIDTH}>
				<DropdownMenu.Item onSelect={() => void startDrawing('blank')}><SquareDashedIcon />{START_LABELS.blank}</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => void startDrawing('starter')}><SproutIcon />{START_LABELS.starter}</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		{@render limited('New world', 'default', PlusIcon, () => void startDrawing(), starting.now ? 'Starting' : undefined)}
	{/if}
{/snippet}

<svelte:head>
	<title>{tabTitle('Your worlds')}</title>
</svelte:head>

<PageHead title="Your worlds">
	{#snippet actions()}
		{#if trash.length > 0}
			<PageTabs label="Views" tabs={views} />
		{/if}
		<!-- A phone cannot use the editor, so the page there makes no world. -->
		<div class="flex items-center gap-2 max-sm:hidden">
			{@render limited('Import', 'outline', UploadIcon, () => fileInput?.click(), importing ? 'Importing' : undefined)}
			<!-- With no worlds, New world stands in the middle of the page. It waits for the list, so it never goes as it is pressed. -->
			{#if trashAsked || hasWorlds || listFailed}{@render newWorld('end')}{/if}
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
				<input
					bind:this={fileInput}
					type="file"
					accept={WORLD_FILE_EXTENSION}
					class="hidden"
					onchange={onFileChosen}
					aria-label="Import a world file"
				/>

				{#if accountSession.status === 'guest' && worlds && worlds.length > 0}
					<p class="text-fg-muted text-sm">
						These worlds are kept only in this browser. <a class={TEXT_LINK} href={signInHref(page.url)}>Sign in</a> to keep them in
						your account and share them.
						{#if kept === false}
							Your browser may delete them to free up space, so export a backup from a world’s menu.
						{/if}
					</p>
				{/if}
				<!-- Said here as well as in the buttons' tooltips. A phone offers no new world, so nothing is said there. -->
				{#if atWorldLimit}
					<p class="text-fg-muted text-sm max-sm:hidden">
						You have reached the limit of {worldsAllowed} cloud worlds.
						{#if supporterHoldsMore(entitlements)}
							<a class={TEXT_LINK} href={PRICING_PATH}>Upgrade to Supporter</a>, or move a world to the trash.
						{:else}
							Move a world to the trash to make room.
						{/if}
					</p>
				{/if}
				{#if claims.running}
					<p class="text-fg-muted text-sm" role="status">
						Moving the worlds from this browser to your account, {claims.remaining} left.
					</p>
				{:else if claimed}
					<div class="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
						<p class="text-danger-text text-sm">{claimed}</p>
						{#if cloudContext()}
							<Button variant="outline" size="sm" onclick={retryClaims}>Try again</Button>
						{/if}
					</div>
				{/if}

				{#if worlds === undefined && listFailed}
					<div class={EMPTY_STATE} role="alert">
						<p class="text-sm font-medium">Could not list your worlds</p>
						<Button
							variant="outline"
							onclick={() => {
								listFailed = false;
								void relist().then(prepareAhead);
							}}>Try again</Button
						>
					</div>
				{:else if worlds === undefined}
					<div class="h-24" aria-busy="true"></div>
				{:else if worlds.length === 0}
					<div class={EMPTY_STATE}>
						<InkSprite rows={ISLAND} />
						<p class="text-sm font-medium">No worlds yet</p>
						{#if accountSession.status === 'guest'}
							<p class="text-sm"><a class={TEXT_LINK} href={signInHref(page.url)}>Sign in</a> to see the worlds in your account.</p>
						{/if}
						<!-- A phone cannot use the editor, so the page there makes no world. -->
						<div class="max-sm:hidden">{@render newWorld('center')}</div>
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
									exporting={exporting === world.id}
									ondelete={() => (deleting = world)}
									{cloud}
									visibility={owned.get(world.id)?.visibility}
									onshare={owned.has(world.id) ? () => void openShare({ ...world, role: 'owner' }) : undefined}
								/>
							</li>
						{/each}
					</ul>
				{/if}
				{#if worldsAllowed !== null}
					<p class="text-fg-muted flex gap-3 text-xs">
						<span class="tabular-nums">
							You’ve created {worlds?.length ?? 0} of {worldsAllowed} cloud worlds.
						</span>
						{#if entitlements && !holdsEveryFeature(entitlements)}
							<a class={TEXT_LINK} href={PRICING_PATH}>See pricing</a>
						{/if}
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
				{exporting}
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
		onleft={() => void relist()}
	/>
{/if}

<SupporterThanks
	bind:open={
		() => paid,
		(open) => {
			if (!open) void goto(WORLDS_PATH, { replace: true });
		}
	}
	client={supabase()}
	accountId={accountSession.account?.id}
	onconfirmed={() => void relist()}
/>
<SupporterEnded bind:open={ended} />

<Dialog.Root open={renaming !== undefined} onOpenChange={closeRenameUnless}>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={confirmRename} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Rename world</Dialog.Title>
			</Dialog.Header>
			<Input bind:value={renameValue} aria-label="World name" maxlength={WORLD_NAME_MAX_LENGTH} />
			<Dialog.Footer>
				<Button type="button" variant="outline" disabled={changes.busy} onclick={() => (renaming = undefined)}>Cancel</Button>
				<Button type="submit" disabled={changes.busy}>
					{#if changes.busy}<Busy>Saving</Busy>{:else}Save{/if}
				</Button>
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
					This removes the world from this browser and can’t be undone. Export a backup first if you might want it later.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={changes.busy}>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action variant="danger" disabled={changes.busy} onclick={confirmDelete}>
				{#if changes.busy}<Busy>{cloud ? 'Moving' : 'Deleting'}</Busy>{:else}{cloud ? 'Move to trash' : 'Delete'}{/if}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<AlertDialog.Root
	open={erasing !== undefined}
	onOpenChange={(open) => {
		if (!open && !changes.busy) erasing = undefined;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete “{erasing?.name}” permanently?</AlertDialog.Title>
			<AlertDialog.Description>The world and its versions are deleted for everyone it was shared with. This cannot be undone.</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={changes.busy}>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action variant="danger" disabled={changes.busy} onclick={confirmErase}>
				{#if changes.busy}<Busy>Deleting</Busy>{:else}Delete permanently{/if}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
