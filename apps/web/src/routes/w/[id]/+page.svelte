<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import HistoryIcon from '@lucide/svelte/icons/history';
	import ImageIcon from '@lucide/svelte/icons/image';
	import PenToolIcon from '@lucide/svelte/icons/pen-tool';
	import { NewerSchemaError } from '@map/doc';
	import { SITE } from '@map/shared';
	import { canWrite } from '@map/sync';
	import { onDestroy, onMount, tick } from 'svelte';
	import { tinykeys } from 'tinykeys';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import AccountControl from '#lib/components/account/account-control.svelte';
	import KilnMark from '#lib/components/brand/kiln-mark.svelte';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import { WORLDS_PATH } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { Editor } from '#lib/editor/editor.svelte.js';
	import EditorToolbar from '#lib/editor/editor-toolbar.svelte';
	import { workerEngine } from '#lib/editor/engine-client.js';
	import FindName from '#lib/editor/find-name.svelte';
	import { isControl, keepsKey, passesTooltip } from '#lib/editor/key-guards.js';
	import MapCanvas from '#lib/editor/map-canvas.svelte';
	import MeasureLabel from '#lib/editor/measure-label.svelte';
	import MenuButton from '#lib/editor/menu-button.svelte';
	import People from '#lib/editor/people.svelte';
	import Pointers from '#lib/editor/pointers.svelte';
	import RoomNotices from '#lib/editor/room-notices.svelte';
	import SaveStatus from '#lib/editor/save-status.svelte';
	import ScaleBar from '#lib/editor/scale-bar.svelte';
	import ShareDialog from '#lib/editor/share-dialog.svelte';
	import SheetMenu from '#lib/editor/sheet-menu.svelte';
	import { AREA_OPTION_KEYS, SHORTCUTS } from '#lib/editor/shortcuts.js';
	import { STAGE_PANELS } from '#lib/editor/stage-panels.js';
	import StageSwitch from '#lib/editor/stage-switch.svelte';
	import { STAGES } from '#lib/editor/stages.js';
	import StyleMenu from '#lib/editor/style-menu.svelte';
	import ToolOptions from '#lib/editor/tool-options.svelte';
	import { TOOLS, toolById } from '#lib/editor/tools.js';
	import TypefaceToggle from '#lib/editor/typeface-toggle.svelte';
	import VersionHistory from '#lib/editor/version-history.svelte';
	import WorldMissing from '#lib/editor/world-missing.svelte';
	import ZoomControls from '#lib/editor/zoom-controls.svelte';
	import type { ExportFormat } from '#lib/export/export.js';
	import ExportDialog from '#lib/export/export-dialog.svelte';
	import FlagDialog from '#lib/gallery/flag-dialog.svelte';
	import { type FlagKind, flagWorld, myFlag } from '#lib/gallery/flags.js';
	import { type GalleryCard, galleryCard, voteForWorld } from '#lib/gallery/gallery.js';
	import VoteButton from '#lib/gallery/vote-button.svelte';
	import { notify } from '#lib/notify.js';
	import { cloudContext } from '#lib/worlds/cloud.js';
	import { viewTokenOf } from '#lib/worlds/links.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldSharing } from '#lib/worlds/sharing.svelte.js';
	import { WorldMarks } from '#lib/worlds/world-marks.svelte.js';
	import {
		downloadWorldFile,
		type OpenWorld,
		openListedWorld,
		openWorld,
		VersionMismatchError,
		WorldNotFoundError,
	} from '#lib/worlds/worlds.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type LoadState = { status: 'loading' } | { status: 'ready'; editor: Editor } | { status: 'missing' } | { status: 'error'; message: string };

	let current = $state.raw<LoadState>({ status: 'loading' });
	let canvas = $state<MapCanvas>();
	let find = $state<FindName>();
	/** The top bar's button for the stage's panel: the keyboard goes back to it when Escape closes the panel. */
	let panelToggle = $state<HTMLButtonElement | null>(null);
	let spaceHeld = $state(false);
	let sharing = $state(false);
	/** The world was asked for by a public link, which says what to tell someone it no longer opens for. */
	let openedByLink = $state(false);
	/** The person's role in a cloud world: a value, so what reads it waits for it to change, not for every edit. */
	const roomRole = $derived(current.status === 'ready' ? current.editor.world.room?.state.role : undefined);
	/** What the share dialog reads and changes, for a member of a cloud world. */
	const worldSharing = $derived.by(() => {
		if (current.status !== 'ready' || !roomRole) return undefined;
		const { world: open } = current.editor;
		const client = cloudContext()?.client;
		return client && !open.byPublicLink ? new WorldSharing(client, open.summary.id, roomRole) : undefined;
	});
	/** Whether the person is in the cloud world open, as a member rather than by a public link. */
	const member = $derived(worldSharing !== undefined);
	/** The marks on the people the world shows (PLAN D91): kept while the person stays in it, whatever their role. */
	const worldMarks = $derived(member && current.status === 'ready' ? new WorldMarks(current.editor.world.summary.id) : undefined);
	/**
	 * The world's card, where it is in the gallery and opened to view, for the visitor to vote for
	 * it or flag it (PLAN D86), and what they flagged it as.
	 */
	let card = $state<GalleryCard | undefined>(undefined);
	let flagged = $state<FlagKind | undefined>(undefined);
	const signedIn = $derived(accountSession.status === 'signed-in');
	$effect(() => {
		if (current.status !== 'ready' || !current.editor.world.byPublicLink) return;
		const client = cloudContext()?.client;
		const worldId = current.editor.world.summary.id;
		if (!client) return;
		void galleryCard(client, worldId)
			.then((found) => {
				card = found;
			})
			.catch(() => undefined);
		if (signedIn) {
			void myFlag(client, worldId)
				.then((kind) => {
					flagged = kind;
				})
				.catch(() => undefined);
		}
	});

	function vote(up: boolean): Promise<number> {
		const client = cloudContext()?.client;
		if (!client || !card) return Promise.reject(new Error('Not in the gallery'));
		return voteForWorld(client, card.id, up);
	}

	function flag(kind: FlagKind, note: string): Promise<void> {
		const client = cloudContext()?.client;
		if (!client || !card) return Promise.reject(new Error('Not in the gallery'));
		return flagWorld(client, card.id, kind, note);
	}
	let historyOpen = $state(false);
	const HISTORY_LABEL = 'Version history';
	const HISTORY_SHUT = 'Sign in to keep versions';
	/**
	 * Supabase, where the person may keep and restore this world's versions: a cloud world they
	 * may edit, by the room's word once it has one, else by what Postgres listed when it opened.
	 * History needs no room: it is read and kept through Postgres and the app's server.
	 */
	const historyClient = $derived.by(() => {
		if (current.status !== 'ready') return undefined;
		const { world } = current.editor;
		const role = roomRole ?? world.role;
		if (!role || !canWrite(role) || world.byPublicLink) return undefined;
		return cloudContext()?.client;
	});
	/** Why version history is shut here, where signing in opens it: a guest's world. */
	const historyShut = $derived(
		current.status === 'ready' &&
			!current.editor.world.room &&
			cloudContext() !== undefined &&
			accountSession.status === 'guest'
			? HISTORY_SHUT
			: undefined,
	);
	let exportOpen = $state(false);
	let exportFormat = $state<ExportFormat>('image');
	let world: OpenWorld | undefined;

	const SPACE = ' ';
	const EXPORT_LABEL = 'Export';
	const BACKUP_LABEL = 'Export backup';
	/** A divider between the top bar's groups of controls, as tall as a control's icon. */
	const GROUP_GAP = 'mx-1 data-vertical:h-5 data-vertical:self-center';
	/** When the page began to open its world, by the page's clock. */
	const openingSince = performance.now();
	const OPENING = { label: 'Opening the world', done: 'World opened' };
	const UPDATING = { label: 'Updating the map', done: 'Map updated' };

	/**
	 * What the page waits for, and since when: its world, until the first map of it is drawn;
	 * after that the map, whenever a change leaves it behind.
	 */
	const wait = $derived.by(() => {
		if (current.status === 'loading') return { ...OPENING, since: openingSince };
		if (current.status !== 'ready') return { ...OPENING, since: undefined };
		const { scene, waitingSince } = current.editor;
		return scene ? { ...UPDATING, since: waitingSince } : { ...OPENING, since: openingSince };
	});

	/** Escape presses that go past an open tooltip (`passesTooltip`), noted as the key comes down. */
	const pastTooltips = new WeakSet<KeyboardEvent>();

	/**
	 * A shortcut's handler. It always keeps the key from the browser, so a shortcut held down or
	 * pressed quickly never falls through to the browser's own (page zoom, for one). The action
	 * itself runs again on a held key only when `repeats` says it should. A key that belongs to
	 * where it is pressed is no shortcut, nor is one already taken: Escape closing a menu, a
	 * dialog or the tooltip of the control the keyboard is on closes that alone. A tooltip the
	 * pointer brought up closes and lets Escape through.
	 */
	function run(action: (editor: Editor) => void, { repeats = false } = {}) {
		return (event: KeyboardEvent) => {
			const taken = event.defaultPrevented && !pastTooltips.has(event);
			if (taken || keepsKey(event.target) || current.status !== 'ready') return;
			event.preventDefault();
			if (!event.repeat || repeats) action(current.editor);
		};
	}

	/**
	 * Version history takes the same place on the right as the stage's panel, so the two take
	 * turns: opening one closes the other, however it was opened.
	 */
	function toggleHistory(editor: Editor): void {
		historyOpen = !historyOpen;
		if (historyOpen) STAGE_PANELS[editor.stage].setOpen(editor, false);
	}

	$effect(() => {
		if (current.status !== 'ready') return;
		const editor = current.editor;
		if (STAGE_PANELS[editor.stage].isOpen(editor)) historyOpen = false;
	});

	/** Closes the stage's panel, giving the keyboard back to its button if the keyboard was in it. */
	function closePanel(editor: Editor): void {
		const panel = STAGE_PANELS[editor.stage];
		if (!panel.isOpen(editor)) return;
		panel.setOpen(editor, false);
		void tick().then(() => {
			if (document.activeElement === document.body) panelToggle?.focus();
		});
	}

	function exportAs(format: ExportFormat): void {
		exportFormat = format;
		exportOpen = true;
	}

	async function exportCurrent() {
		if (!world) return;
		try {
			await downloadWorldFile(world);
			notify.success('Backup downloaded');
		} catch (error) {
			notify.error('Could not export this world', {
				description: error instanceof Error ? error.message : undefined,
			});
		}
	}

	// A world that may only be viewed here holds to the View stage (PLAN D71), from the moment its room says so.
	$effect(() => {
		if (current.status === 'ready' && current.editor.readOnly) current.editor.stage = 'view';
	});

	onMount(() => {
		// A public link opens the world to view, past the prefetcher, which knows only one's own worlds.
		const viewToken = viewTokenOf(location.hash);
		openedByLink = viewToken !== undefined;
		// A world no one here may open as their own may be in the gallery, and opens to view at its address.
		const opening = viewToken
			? openWorld(data.worldId, viewToken).then((open) => ({ world: open, prepared: undefined }))
			: worldPrefetcher()
					.open(data.worldId)
					.catch((error: unknown) => {
						if (!(error instanceof WorldNotFoundError)) throw error;
						return openListedWorld(data.worldId).then((open) => ({ world: open, prepared: undefined }));
					});
		opening
			.then(({ world: open, prepared }) => {
				world = open;
				current = { status: 'ready', editor: new Editor(open, workerEngine(), prepared) };
			})
			.catch((error: unknown) => {
				if (error instanceof WorldNotFoundError) current = { status: 'missing' };
				else if (error instanceof NewerSchemaError || error instanceof VersionMismatchError)
					current = { status: 'error', message: error.message };
				else current = { status: 'error', message: 'This world could not be opened.' };
			});

		const toolKeys = Object.fromEntries(TOOLS.map((tool) => [tool.shortcut, run((editor) => (editor.tool = tool.id))]));
		const stageKeys = Object.fromEntries(
			STAGES.map((stage) => [stage.shortcut, run((editor) => (editor.stage = stage.id))]),
		);
		const optionKeys = Object.fromEntries(
			AREA_OPTION_KEYS.map((key, index) => [
				key,
				run((editor) => editor.chooseToolOption(toolById(editor.tool), index)),
			]),
		);
		const held = { repeats: true };
		const unbind = tinykeys(
			window,
			{
				...toolKeys,
				...stageKeys,
				...optionKeys,
				[SHORTCUTS.undo]: run((editor) => editor.undo(), held),
				[SHORTCUTS.redo]: run((editor) => editor.redo(), held),
				[SHORTCUTS.zoomIn]: run((editor) => editor.zoomIn(), held),
				[SHORTCUTS.zoomOut]: run((editor) => editor.zoomOut(), held),
				[SHORTCUTS.fit]: run((editor) => editor.fitWorld()),
				[SHORTCUTS.brushSmaller]: run((editor) => editor.resizeBrush(-1), held),
				[SHORTCUTS.brushLarger]: run((editor) => editor.resizeBrush(1), held),
				[SHORTCUTS.grid]: run((editor) => editor.toggleGrid()),
				[SHORTCUTS.find]: run(() => find?.show()),
				[SHORTCUTS.nameHidden]: run((editor) => editor.toggleBarName()),
				[SHORTCUTS.barSmaller]: run((editor) => editor.resizeBar(-1), held),
				[SHORTCUTS.barLarger]: run((editor) => editor.resizeBar(1), held),
				[SHORTCUTS.barSize]: run((editor) => editor.resizeBar(0)),
				[SHORTCUTS.barDefault]: run((editor) => editor.resetBar()),
				[SHORTCUTS.barDescribe]: run((editor) => editor.describeBarName()),
				[SHORTCUTS.peakShape]: run((editor) => editor.toggleBarShape()),
				// Escape backs out of the innermost thing first: a press under way, a line measured,
				// what is being placed or is selected; only with nothing else does the panel close.
				Escape: run((editor) => {
					const pressed = canvas?.cancelStroke() ?? false;
					const measured = editor.clearMeasurement();
					if (pressed || measured || editor.escape()) return;
					if (historyOpen) historyOpen = false;
					else closePanel(editor);
				}),
			},
			// The library skips held keys by default; `run` decides what a held key does.
			{ ignore: (event) => event.isComposing },
		);
		// Space held moves the map, wherever a click left the keyboard. A control the keyboard
		// itself was brought to is pressed by Space, as everywhere.
		let reachedByKeys = false;
		const onFocusIn = (event: FocusEvent) => {
			reachedByKeys = event.target instanceof Element && event.target.matches(':focus-visible');
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== SPACE || keepsKey(event.target)) return;
			if (reachedByKeys && isControl(event.target)) return;
			event.preventDefault();
			spaceHeld = true;
		};
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === SPACE) spaceHeld = false;
		};
		// A tooltip closes on Escape before a shortcut sees the key, and shows as closed by then:
		// whose tooltip it was is read first, in the capture phase.
		const onKeyDownFirst = (event: KeyboardEvent) => {
			if (passesTooltip(event.key, event.target)) pastTooltips.add(event);
		};
		window.addEventListener('focusin', onFocusIn);
		window.addEventListener('keydown', onKeyDownFirst, { capture: true });
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		return () => {
			unbind();
			window.removeEventListener('focusin', onFocusIn);
			window.removeEventListener('keydown', onKeyDownFirst, { capture: true });
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
		};
	});

	onDestroy(() => {
		if (current.status === 'ready') current.editor.destroy();
		void world?.close();
	});
</script>

<svelte:head>
	<title>{current.status === 'ready' ? `${current.editor.world.summary.name} · ${SITE.name}` : SITE.name}</title>
</svelte:head>

<div class="flex h-full flex-col">
	<!--
		The top bar: the world, the stages, and what acts on the whole world, in groups: its look
		(where it is edited), finding and the stage's panel, then its backup and the theme. Every
		control is one height, and the stages stay in the middle however the sides fill.
	-->
	<header class="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b px-3">
		<div class="flex min-w-0 items-center gap-2">
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button {...props} href={WORLDS_PATH} variant="ghost" size="icon" aria-label="All worlds" class="group/brand">
							<KilnMark class="size-5" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom">All worlds</Tooltip.Content>
			</Tooltip.Root>
			<h1 class="min-w-0 truncate text-sm font-semibold tracking-tight">
				{current.status === 'ready' ? current.editor.world.summary.name : SITE.name}
			</h1>
			{#if current.status === 'ready'}
				<SaveStatus editor={current.editor} />
				{#if card && !card.member}
					<VoteButton
						worldName={card.name}
						votes={card.votes}
						voted={card.voted}
						member={false}
						signInHref={signedIn ? undefined : signInHref(page.url)}
						{vote}
					/>
					{#if signedIn}<FlagDialog worldName={card.name} bind:flagged {flag} />{/if}
				{/if}
				{#if current.editor.world.room}
					<Separator orientation="vertical" class={GROUP_GAP} />
					<People room={current.editor.world.room} selfId={accountSession.account?.id ?? ''} marks={worldMarks} />
					{#if worldSharing}
						<Button variant="outline" onclick={() => (sharing = true)}>Share</Button>
						<ShareDialog
							bind:open={sharing}
							worldName={current.editor.world.summary.name}
							sharing={worldSharing}
							marks={worldMarks}
							selfId={accountSession.account?.id ?? ''}
							onleft={() => void goto(WORLDS_PATH)}
						/>
					{/if}
				{/if}
			{/if}
		</div>
		<div class="flex items-center">
			<!-- Someone who may only view has one stage, View, and nothing to switch between. -->
			{#if current.status === 'ready' && !current.editor.readOnly}
				<StageSwitch editor={current.editor} />
			{/if}
		</div>
		<div class="flex min-w-0 items-center justify-end gap-1">
			{#if current.status === 'ready'}
				{@const editor = current.editor}
				{@const panel = STAGE_PANELS[editor.stage]}
				<!-- The world's colors and typeface are part of the world: where it is only viewed they are not changed. -->
				{#if editor.canEdit}
					<StyleMenu {editor} />
					<TypefaceToggle {editor} />
					<SheetMenu {editor} />
					<Separator orientation="vertical" class={GROUP_GAP} />
				{/if}
				<FindName bind:this={find} {editor} />
				<!-- Where the bar is narrow the panel's button keeps its icon alone, and its tooltip says what it opens: there alone, as the button says so itself where it has room. -->
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Toggle
								{...props}
								bind:ref={panelToggle}
								aria-label={panel.label}
								pressed={panel.isOpen(editor)}
								onPressedChange={(open) => panel.setOpen(editor, open)}
							>
								<panel.icon />
								<span class="max-2xl:hidden">{panel.label}</span>
							</Toggle>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom" class="2xl:hidden">{panel.label}</Tooltip.Content>
				</Tooltip.Root>
				<Separator orientation="vertical" class={GROUP_GAP} />
				{#if historyClient || historyShut}
					<Tooltip.Root>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<Button
									{...props}
									variant="ghost"
									size="icon"
									aria-label={HISTORY_LABEL}
									aria-pressed={historyClient ? historyOpen : undefined}
									aria-disabled={historyShut ? 'true' : undefined}
									class="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
									onclick={() => {
										if (historyClient) toggleHistory(editor);
									}}
								>
									<HistoryIcon />
								</Button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content side="bottom">{historyShut ?? HISTORY_LABEL}</Tooltip.Content>
					</Tooltip.Root>
				{/if}
				<!-- Quiet while its dialog is open: see the menu button. -->
				<MenuButton label={EXPORT_LABEL} icon={DownloadIcon} quiet={exportOpen}>
					<DropdownMenu.Item onSelect={() => exportAs('image')}><ImageIcon />Export image…</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => exportAs('vector')}><PenToolIcon />Export SVG…</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item onSelect={exportCurrent}><DownloadIcon />{BACKUP_LABEL}</DropdownMenu.Item>
				</MenuButton>
			{/if}
			<AccountControl />
		</div>
	</header>
	<main class="relative flex-1 overflow-hidden">
		{#if current.status === 'ready'}
			<MapCanvas bind:this={canvas} editor={current.editor} {spaceHeld} />
			<MeasureLabel editor={current.editor} />
			<EditorToolbar editor={current.editor} />
			<ToolOptions editor={current.editor} />
			<ScaleBar editor={current.editor} />
			<ZoomControls editor={current.editor} />
			{@const Panel = STAGE_PANELS[current.editor.stage].component}
			<Panel editor={current.editor} />
			{#if current.editor.world.room}
				<Pointers editor={current.editor} room={current.editor.world.room} />
				<RoomNotices room={current.editor.world.room} onexport={exportCurrent} />
			{/if}
			{#if historyClient && historyOpen}
				<VersionHistory world={current.editor.world} client={historyClient} marks={worldMarks} onclose={() => (historyOpen = false)} />
			{/if}
			<ExportDialog bind:open={exportOpen} format={exportFormat} editor={current.editor} worldName={current.editor.world.summary.name} />
		{:else if current.status === 'missing'}
			<WorldMissing byLink={openedByLink} session={accountSession.status} signInHref={signInHref(page.url)} />
		{:else if current.status === 'error'}
			<div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
				<p class="font-medium">{current.message}</p>
				<Button href={WORLDS_PATH}>Go to your worlds</Button>
			</div>
		{/if}
		<LoadingBar
			since={wait.since}
			label={wait.label}
			done={wait.done}
			quiet={current.status === 'missing' || current.status === 'error'}
		/>
	</main>
</div>
