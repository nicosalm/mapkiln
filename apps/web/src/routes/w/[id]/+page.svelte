<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import HistoryIcon from '@lucide/svelte/icons/history';
	import ImageIcon from '@lucide/svelte/icons/image';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import PenToolIcon from '@lucide/svelte/icons/pen-tool';
	import ScrollTextIcon from '@lucide/svelte/icons/scroll-text';
	import { SITE } from '@map/shared';
	import { canWrite } from '@map/sync';
	import { onDestroy, onMount, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { tinykeys } from 'tinykeys';
	import { freeEntitlements, myEntitlements, worldEntitlements } from '#lib/account/entitlements.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { shownName } from '#lib/account/shown-name.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import {
		EDITOR_FITS_QUERY,
		GALLERY_PATH,
		PUBLIC_PAGE_WORDS,
		tabTitle,
		WORLDS_PATH,
	} from '#lib/components/site/site.js';
	import SiteNotice from '#lib/components/site/site-notice.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import UnavailableButton from '#lib/components/unavailable-button.svelte';
	import BarToggle from '#lib/editor/bar-toggle.svelte';
	import { plainText, readDescription } from '#lib/editor/description-markdown.js';
	import { Editor } from '#lib/editor/editor.svelte.js';
	import EditorBar from '#lib/editor/editor-bar.svelte';
	import EditorToolbar from '#lib/editor/editor-toolbar.svelte';
	import EmptyWorld from '#lib/editor/empty-world.svelte';
	import { workerEngine } from '#lib/editor/engine-client.js';
	import FindName from '#lib/editor/find-name.svelte';
	import HistoryPanel from '#lib/editor/history-panel.svelte';
	import { inMenuOrDialog, isControl, keepsKey, passesTooltip } from '#lib/editor/key-guards.js';
	import KeysDialog from '#lib/editor/keys-dialog.svelte';
	import MapCanvas from '#lib/editor/map-canvas.svelte';
	import MeasureLabel from '#lib/editor/measure-label.svelte';
	import MenuButton from '#lib/editor/menu-button.svelte';
	import { fetchAheadForOffline } from '#lib/editor/offline.js';
	import People from '#lib/editor/people.svelte';
	import Pointers from '#lib/editor/pointers.svelte';
	import RoomNotices from '#lib/editor/room-notices.svelte';
	import { type RoundOut, roundOutOf } from '#lib/editor/round-out.svelte.js';
	import RoundOutBar from '#lib/editor/round-out-bar.svelte';
	import SaveStatus from '#lib/editor/save-status.svelte';
	import { SAVED_WORDS, savedWhere, savedWords } from '#lib/editor/save-words.js';
	import ScaleBar from '#lib/editor/scale-bar.svelte';
	import ShareDialog from '#lib/editor/share-dialog.svelte';
	import { AREA_OPTION_KEYS, FIND_TOO, PLAIN_ZOOM_KEYS, SHORTCUTS } from '#lib/editor/shortcuts.js';
	import { panelOf } from '#lib/editor/stage-panels.js';
	import StageSwitch from '#lib/editor/stage-switch.svelte';
	import { STAGES } from '#lib/editor/stages.js';
	import StylePanel from '#lib/editor/style-panel.svelte';
	import ToolButton from '#lib/editor/tool-button.svelte';
	import ToolOptions from '#lib/editor/tool-options.svelte';
	import { TOOLS, toolById } from '#lib/editor/tools.js';
	import { rememberedView, rememberView } from '#lib/editor/view-memory.js';
	import WorldDetails from '#lib/editor/world-details.svelte';
	import WorldMissing from '#lib/editor/world-missing.svelte';
	import WorldTitle from '#lib/editor/world-title.svelte';
	import ZoomControls from '#lib/editor/zoom-controls.svelte';
	import { tellFailure } from '#lib/errors/failures-told.js';
	import { allowanceOf, EVERYTHING, type ExportAllowance, type Exporter } from '#lib/export/allowance.js';
	import type { ExportFormat } from '#lib/export/export.js';
	import ExportDialog from '#lib/export/export-dialog.svelte';
	import { TRY_AGAIN } from '#lib/failures.js';
	import { type FlagKind, myFlag } from '#lib/gallery/flags.js';
	import { type GalleryCard, galleryCard, voteForWorld } from '#lib/gallery/gallery.js';
	import VoteButton from '#lib/gallery/vote-button.svelte';
	import { notify } from '#lib/notify.js';
	import ReportWorldButton from '#lib/reports/report-world-button.svelte';
	import { servedTitle } from '#lib/served-head.js';
	import { claims } from '#lib/worlds/claim.svelte.js';
	import { cloudContext } from '#lib/worlds/cloud.js';
	import { viewTokenOf } from '#lib/worlds/links.js';
	import { type OpenFailure, openFailure } from '#lib/worlds/open-failure.js';
	import { openForPage } from '#lib/worlds/opening.js';
	import { worldPrefetcher } from '#lib/worlds/prefetch.js';
	import { WorldSharing } from '#lib/worlds/sharing.svelte.js';
	import { protectStorage } from '#lib/worlds/start.js';
	import { WorldMarks } from '#lib/worlds/world-marks.svelte.js';
	import {
		claimedWorld,
		DEFAULT_WORLD_NAME,
		downloadWorldFile,
		fitWorldName,
		type OpenWorld,
		openListedWorld,
		openWorld,
		renameWorld,
		WorldNotFoundError,
	} from '#lib/worlds/worlds.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type LoadState = { status: 'loading' } | { status: 'ready'; editor: Editor } | OpenFailure;

	let current = $state.raw<LoadState>({ status: 'loading' });
	let canvas = $state<MapCanvas>();
	let find = $state<FindName>();
	/** The top bar's button for the stage's panel: the keyboard goes back to it when Escape closes the panel. */
	let panelToggle = $state<HTMLButtonElement | null>(null);
	/** The panel open in the stage panel's place, if one is. */
	let sidePanel = $state<'style' | 'history'>();
	/** The top bar's button for the Style panel: the keyboard goes back to it when the panel closes under it. */
	let styleToggle = $state<HTMLButtonElement | null>(null);
	const STYLE_LABEL = 'Style settings';
	/** What Style's button reads: its palette says the rest, as the sliders do beside World. */
	const STYLE_SHORT = 'Style';
	let spaceHeld = $state(false);
	let sharing = $state(false);
	/** The public link the world was asked for by, if any: it opens the world to view, and says what to tell someone it no longer opens for. */
	const viewToken = viewTokenOf(location.hash);
	const openedByLink = viewToken !== undefined;
	/**
	 * The person's role in a cloud world: the room's word, else Postgres's as the world opened, so
	 * Share stands from the first frame rather than once the room answers. A value, so what reads it
	 * waits for it to change, not for every edit.
	 */
	const roomRole = $derived(
		current.status === 'ready'
			? (current.editor.world.room?.state.role ?? (current.editor.world.room ? current.editor.world.role : undefined))
			: undefined,
	);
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

	const YOUR_WORLDS = { href: WORLDS_PATH, label: 'Your worlds' };
	const GALLERY_NAME = PUBLIC_PAGE_WORDS[GALLERY_PATH].name;
	/** The gallery's page this tab came from, its order and page kept, to go back to; none from anywhere else. */
	let fromGallery = $state<string | undefined>(undefined);
	afterNavigate(({ from }) => {
		if (from?.url.pathname === GALLERY_PATH) fromGallery = `${from.url.pathname}${from.url.search}`;
	});
	/**
	 * The level above the world: the gallery page the person came from, whoever they are; else
	 * their worlds, where every world they are in is listed, their own and those shared with them;
	 * else the gallery, for a visitor to a world listed there; and the site itself for one who came
	 * by a link, which the bar leads home to.
	 */
	const up = $derived.by(() => {
		if (openedByLink) return undefined;
		if (fromGallery) return { href: fromGallery, label: GALLERY_NAME };
		return current.status === 'ready' && current.editor.world.byPublicLink
			? { href: GALLERY_PATH, label: GALLERY_NAME }
			: YOUR_WORLDS;
	});

	/** Renames the world from its bar: at once here, and back as it was where the name could not be kept. */
	async function rename(editor: Editor, name: string): Promise<void> {
		const before = editor.name;
		editor.retitle(fitWorldName(name));
		try {
			await renameWorld(editor.world.summary.id, editor.name);
		} catch {
			editor.retitle(before);
			notify.error('Could not rename this world', { description: TRY_AGAIN });
		}
	}

	/** The world's name in the bar: the keyboard goes back to it when the world's Details close under it. */
	let worldToggle = $state<HTMLButtonElement | null>(null);
	$effect(() => {
		if (current.status !== 'ready' || !current.editor.worldDetailsOpen) return;
		const { editor } = current;
		return () => {
			if (editor.detailsId === undefined) backTo(worldToggle);
		};
	});

	/** Opens the world's Details, or shuts them. A world with no name of its own yet opens to be given one. */
	function toggleWorldDetails(editor: Editor): void {
		if (editor.worldDetailsOpen) editor.closeDetails();
		else editor.openWorldDetails(editor.name === DEFAULT_WORLD_NAME ? { edit: 'name' } : {});
	}

	/** Round out for the open world (PLAN D150). */
	const roundOut = $derived(current.status === 'ready' ? roundOutOf(current.editor) : undefined);

	/** The top bar's button for History: the keyboard goes back to it when the view closes under it. */
	let historyToggle = $state<HTMLButtonElement | null>(null);
	const HISTORY_LABEL = 'History';
	const HISTORY_SHUT = 'Sign in to save versions.';
	const SHARE_SHUT = 'Sign in to share';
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
	/** The world's own description in plain words, which its description in the gallery starts from. */
	const worldWords = $derived.by(() => {
		if (current.status !== 'ready') return '';
		const { editor } = current;
		const named = (part: { mention: string; name: string }) => editor.entity(part.mention)?.name ?? part.name;
		return plainText(readDescription(editor.description ?? []), named);
	});
	/** Why no versions are kept here, where signing in would keep them: a guest's world. */
	const historyShut = $derived(
		current.status === 'ready' &&
			!current.editor.world.room &&
			cloudContext() !== undefined &&
			accountSession.status === 'guest'
			? HISTORY_SHUT
			: undefined,
	);
	/**
	 * Whether a backup of the world may be taken here: by whoever may edit it. Someone who only
	 * views it is given its pictures, not a copy of the world to make their own (DEFERRED, forks).
	 */
	const mayBackUp = $derived.by(() => {
		if (current.status !== 'ready' || current.editor.world.byPublicLink) return false;
		const role = roomRole ?? current.editor.world.role;
		return role === undefined || canWrite(role);
	});
	/**
	 * Who exports the world here, and what the plan that holds it allows of an export (PLAN D87):
	 * its owner's, for the people in it; the free tier's, for a guest's own world and for a visitor.
	 * Nothing is held back until a plan is read, nor where none can be.
	 */
	const exporter = $derived.by((): Exporter => {
		if (current.status !== 'ready') return 'owner';
		if (current.editor.world.byPublicLink) return 'visitor';
		const role = roomRole ?? current.editor.world.role;
		return role === undefined || role === 'owner' ? 'owner' : 'member';
	});
	let allowance = $state.raw<ExportAllowance>(EVERYTHING);
	/** What the plan of someone in another's world allows them, who is not offered what they have. */
	let ownAllowance = $state.raw<ExportAllowance>();
	/** How many days the world's versions are kept, by its owner's plan. */
	let versionsKeptDays = $state<number | null>(null);
	$effect(() => {
		const client = cloudContext()?.client;
		if (current.status !== 'ready' || !client) return;
		const { world: open } = current.editor;
		const inWorld = !open.byPublicLink && (roomRole ?? open.role) !== undefined;
		const held = inWorld ? worldEntitlements(client, open.summary.id) : freeEntitlements(client);
		const own = exporter === 'member' ? myEntitlements(client).catch(() => undefined) : undefined;
		let stale = false;
		Promise.all([held, own])
			.then(([read, mine]) => {
				if (stale) return;
				allowance = allowanceOf(read);
				versionsKeptDays = read?.historyDays ?? null;
				ownAllowance = mine && allowanceOf(mine);
			})
			.catch(() => undefined);
		return () => {
			stale = true;
		};
	});
	let exportOpen = $state(false);
	let keysOpen = $state(false);
	let exportFormat = $state<ExportFormat>('image');
	let world: OpenWorld | undefined;

	const SPACE = ' ';
	/** Where the world is looked at is kept once the view has rested this long: a pan or a zoom writes once. */
	const VIEW_KEPT_AFTER_MS = 300;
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
	 * pointer brought up closes and lets Escape through. A shortcut that works `whileTyping` is
	 * taken from a text field too.
	 */
	function run(action: (editor: Editor) => void, { repeats = false, whileTyping = false } = {}) {
		const keeps = whileTyping ? inMenuOrDialog : keepsKey;
		return (event: KeyboardEvent) => {
			const taken = event.defaultPrevented && !pastTooltips.has(event);
			if (taken || keeps(event.target) || current.status !== 'ready') return;
			event.preventDefault();
			if (!event.repeat || repeats) action(current.editor);
		};
	}

	/** An arrow goes through the Details while they are read, and is the map's or a control's otherwise. */
	const pageKey = (by: 1 | -1) => (event: KeyboardEvent) => {
		if (current.status === 'ready' && current.editor.readsDetails) run((editor) => editor.stepDetails(by), { repeats: true })(event);
	};

	/**
	 * Save: the browser's own Save page never opens over a world being edited, even from a field,
	 * and what is said is where the world is kept once the writes under way are done.
	 */
	function saveKey(event: KeyboardEvent): void {
		if (current.status !== 'ready' || current.editor.readOnly) return;
		event.preventDefault();
		if (event.repeat) return;
		const { editor } = current;
		const say = (keptHere: boolean) => {
			const where = savedWhere(editor.world.room?.state, keptHere);
			if (where === 'refused') notify.warning(SAVED_WORDS.refused);
			else notify.success(savedWords(where));
		};
		void editor.save().then(
			() => say(true),
			() => say(false),
		);
	}

	/**
	 * Handles a Round out step key. It works from a text field too, like Save, because fixing an
	 * issue often means typing. While Round out is closed the browser keeps the key for Find Next.
	 */
	function roundOutKey(step: (stepped: RoundOut) => void) {
		return (event: KeyboardEvent) => {
			if (!roundOut?.open) return;
			event.preventDefault();
			if (!event.repeat) step(roundOut);
		};
	}

	/**
	 * The stage's panel, Style and History take the same place on the right, so they take turns:
	 * opening one closes the others, however it was opened.
	 */
	function setSidePanel(editor: Editor, which: 'style' | 'history', open: boolean): void {
		sidePanel = open && freesPlace(editor) ? which : undefined;
	}

	/** Closes the stage's panel for another to take its place. False where it stays to ask about unsaved Details. */
	function freesPlace(editor: Editor): boolean {
		const panel = panelOf(editor.stage);
		panel.setOpen(editor, false);
		return !panel.isOpen(editor);
	}

	// The stage's panel opens in ways of its own (a thing's Details open the Outline), and stays
	// where shutting it waits on a question: then it keeps the place.
	$effect(() => {
		if (current.status !== 'ready') return;
		const editor = current.editor;
		if (!panelOf(editor.stage).isOpen(editor)) return;
		sidePanel = undefined;
	});

	/** Gives the keyboard to a panel's button once the panel is gone, if the keyboard was in the panel. */
	function backTo(toggle: HTMLElement | null): void {
		void tick().then(() => {
			if (document.activeElement === document.body) toggle?.focus();
		});
	}

	/** Closes the stage's panel, giving the keyboard back to its button if the keyboard was in it. */
	function closePanel(editor: Editor): void {
		const panel = panelOf(editor.stage);
		if (!panel.isOpen(editor)) return;
		panel.setOpen(editor, false);
		backTo(panelToggle);
	}

	function closeSidePanel(): void {
		const toggle = sidePanel === 'style' ? styleToggle : historyToggle;
		sidePanel = undefined;
		backTo(toggle);
	}

	function closeRoundOut(): void {
		roundOut?.close();
		backTo(roundOut?.opener ?? null);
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
			console.error('Exporting the backup failed', error);
			tellFailure(error, 'exporting a backup');
			notify.error('Could not export the backup', { description: TRY_AGAIN });
		}
	}

	/** Whether the world had nothing painted in it when it opened. */
	let openedBlank = $state(false);
	$effect(() => {
		if (current.status !== 'ready' || !openedBlank || current.editor.unpainted) return;
		openedBlank = false;
		void protectStorage();
	});

	// Where the world is looked at is kept in this browser, so it opens there again.
	$effect(() => {
		if (current.status !== 'ready') return;
		const { editor } = current;
		const { view } = editor;
		const kept = setTimeout(() => rememberView(editor.world.summary.id, view, editor.bounds), VIEW_KEPT_AFTER_MS);
		return () => clearTimeout(kept);
	});

	// A guest's world open here when signing in moves it to the account (PLAN D99) joins its room in
	// place: it is saved to the account and shared from the bar without being opened again.
	$effect(() => {
		if (current.status !== 'ready') return;
		const { editor } = current;
		const open = editor.world;
		if (open.room || open.byPublicLink) return;
		let gone = false;
		let joining = false;
		/** A claim landed while the last look was under way: look once more. */
		let again = false;
		const join = async () => {
			if (joining) {
				again = true;
				return;
			}
			joining = true;
			const joined = await claimedWorld(open).catch(() => undefined);
			joining = false;
			if (gone) {
				joined?.room?.destroy();
			} else if (joined) {
				world = joined;
				editor.join(joined);
			} else if (again) {
				again = false;
				void join();
			}
		};
		void join();
		const stop = claims.onClaimed(() => void join());
		return () => {
			gone = true;
			stop();
		};
	});

	// Updates this person's name for everyone in the world as soon as it changes.
	$effect(() => {
		const { account } = accountSession;
		if (current.status === 'ready' && account) current.editor.world.room?.rename(shownName(account));
	});

	/** Whether the editor fits the screen: on a phone the world is only viewed, by touch (PLAN D94). */
	const editorFits = new MediaQuery(EDITOR_FITS_QUERY);
	$effect(() => {
		if (current.status === 'ready') current.editor.fitsScreen = editorFits.current;
	});

	// A world that may only be viewed here holds to the View stage (PLAN D71), from the moment its room says so.
	$effect(() => {
		if (current.status === 'ready' && current.editor.readOnly) current.editor.stage = 'view';
	});

	// Without its first map there is nothing of the world to work on.
	$effect(() => {
		if (current.status !== 'ready' || !current.editor.undrawn) return;
		current.editor.destroy();
		current = openFailure(undefined);
	});

	/** Never while the map waits for its own files, nor for a phone, which cannot export. */
	function fetchAhead() {
		if (editorFits.current) void fetchAheadForOffline();
	}

	onMount(() => {
		// A public link opens the world to view, past the prefetcher, which knows only one's own worlds.
		// A world no one here may open as their own may be in the gallery, and opens to view at its address.
		const opening = viewToken
			? openWorld(data.worldId, viewToken).then((open) => ({ world: open, prepared: undefined }))
			: worldPrefetcher()
					.open(data.worldId)
					.catch((error: unknown) => {
						if (!(error instanceof WorldNotFoundError)) throw error;
						return openListedWorld(data.worldId).then((open) => ({ world: open, prepared: undefined }));
					});
		const forPage = openForPage(opening, ({ world: late }) => void late.close());
		forPage.opened
			.then((arrived) => {
				if (!arrived) return;
				const { world: open, prepared } = arrived;
				world = open;
				const editor = new Editor(open, workerEngine(), prepared, {
					lookedAt: rememberedView(open.summary.id),
					onLand: true,
				});
				if (!editorFits.current) editor.outlineOpen = false;
				openedBlank = editor.unpainted && !open.byPublicLink;
				current = { status: 'ready', editor };
			})
			.catch((error: unknown) => {
				current = openFailure(error);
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
		// From a text field the browser would open its own search, which cannot see the map's names.
		const findKey = run(() => find?.show(), { whileTyping: true });
		const unbind = tinykeys(
			window,
			{
				...toolKeys,
				...stageKeys,
				...optionKeys,
				[SHORTCUTS.save]: saveKey,
				[SHORTCUTS.undo]: run((editor) => editor.undo(), held),
				[SHORTCUTS.redo]: run((editor) => editor.redo(), held),
				[SHORTCUTS.zoomIn]: run((editor) => editor.zoomIn(), held),
				[SHORTCUTS.zoomOut]: run((editor) => editor.zoomOut(), held),
				...Object.fromEntries(PLAIN_ZOOM_KEYS.in.map((key) => [key, run((editor) => editor.zoomIn(), held)])),
				...Object.fromEntries(PLAIN_ZOOM_KEYS.out.map((key) => [key, run((editor) => editor.zoomOut(), held)])),
				[SHORTCUTS.fit]: run((editor) => editor.fitWorld()),
				[SHORTCUTS.brushSmaller]: run((editor) => editor.resizeBrush(-1), held),
				[SHORTCUTS.brushLarger]: run((editor) => editor.resizeBrush(1), held),
				[SHORTCUTS.grid]: run((editor) => editor.toggleGrid()),
				[SHORTCUTS.find]: findKey,
				[FIND_TOO]: findKey,
				[SHORTCUTS.keys]: run(() => (keysOpen = true)),
				[SHORTCUTS.rename]: run((editor) => editor.renameBar()),
				[SHORTCUTS.nameHidden]: run((editor) => editor.toggleBarName()),
				[SHORTCUTS.barSmaller]: run((editor) => editor.resizeBar(-1), held),
				[SHORTCUTS.barLarger]: run((editor) => editor.resizeBar(1), held),
				[SHORTCUTS.barSize]: run((editor) => editor.resizeBar(0)),
				[SHORTCUTS.barDefault]: run((editor) => editor.resetBar()),
				[SHORTCUTS.details]: run((editor) => editor.toggleDetails()),
				[SHORTCUTS.detailsPrevious]: pageKey(-1),
				[SHORTCUTS.detailsNext]: pageKey(1),
				[SHORTCUTS.peakShape]: run((editor) => editor.toggleBarShape()),
				[SHORTCUTS.barType]: run((editor) => editor.changeBarType()),
				[SHORTCUTS.roundOutNext]: roundOutKey((stepped) => stepped.next()),
				[SHORTCUTS.roundOutPrevious]: roundOutKey((stepped) => stepped.previous()),
				// Escape backs out of the innermost thing first: a press under way, a line measured,
				// a thing's Details, what is being placed or is selected; only with nothing else does
				// Round out close, and then the panel.
				Escape: run((editor) => {
					const pressed = canvas?.cancelStroke() ?? false;
					const measured = editor.clearMeasurement();
					if (pressed || measured) return;
					if (editor.detailsId !== undefined) {
						editor.closeDetails();
						return;
					}
					if (editor.escape()) return;
					if (roundOut?.open) closeRoundOut();
					else if (sidePanel) closeSidePanel();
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
			forPage.leave();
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

<!-- Until the world is open the page keeps the title it was served with: a listed world's is its name already (PLAN D94). -->
<svelte:head>
	<title>{current.status === 'ready' ? tabTitle(current.editor.name) : (servedTitle() ?? SITE.name)}</title>
</svelte:head>

<div class="flex h-full flex-col">
	<SiteNotice wide />
	<!--
		The top bar: where the world is and its name, the stages, and what acts on the whole world,
		in groups: its look, finding and the stage's panel; its history and exports; then who is in
		it, with sharing and the account. Every control is one height.
	-->
	{#snippet worldHeading()}
		{#if current.status === 'ready'}
			{@const editor = current.editor}
			<WorldTitle bind:ref={worldToggle} name={editor.name} open={editor.worldDetailsOpen} ontoggle={() => toggleWorldDetails(editor)} />
			<SaveStatus {editor} />
			{#if card && !card.member}
				<VoteButton
					worldName={card.name}
					votes={card.votes}
					voted={card.voted}
					member={false}
					signInHref={signedIn ? undefined : signInHref(page.url)}
					{vote}
				/>
				<!-- For a visitor who does not think to press the name. A phone's bar keeps its room for that. -->
				<span class="contents max-sm:hidden">
					<ToolButton label="World details" icon={ScrollTextIcon} side="bottom" pressed={editor.worldDetailsOpen} onclick={() => toggleWorldDetails(editor)} />
				</span>
				{#if signedIn}<ReportWorldButton worldId={card.id} worldName={card.name} bind:reported={flagged} />{/if}
			{/if}
		{/if}
	{/snippet}
	<!-- Until the world is open the bar says only where it leads. -->
	<EditorBar {up} heading={current.status === 'ready' ? worldHeading : undefined}>
		{#snippet center()}
			<!-- Someone who may only view has one stage, View, and nothing to switch between. -->
			{#if current.status === 'ready' && !current.editor.readOnly}
				<StageSwitch editor={current.editor} />
			{/if}
		{/snippet}
		{#snippet actions()}
			{#if current.status === 'ready'}
				{@const editor = current.editor}
				{@const panel = panelOf(editor.stage)}
				<div class="flex items-center gap-1">
					<!-- What opens a panel on the right comes first: the stage's own, then the world's look. -->
					<BarToggle
						bind:ref={panelToggle}
						label={panel.label}
						short={panel.short}
						icon={panel.icon}
						pressed={panel.isOpen(editor)}
						onchange={(open) => panel.setOpen(editor, open)}
					/>
					<!-- The world's look is part of the world: where it is only viewed it is not changed. -->
					{#if editor.canEdit}
						<BarToggle
							bind:ref={styleToggle}
							label={STYLE_LABEL}
							short={STYLE_SHORT}
							icon={PaletteIcon}
							pressed={sidePanel === 'style'}
							onchange={(open) => setSidePanel(editor, 'style', open)}
						/>
					{/if}
					<Separator orientation="vertical" class="{GROUP_GAP} max-sm:hidden" />
					<!-- On a phone the Outline finds a name, and nothing is exported: the bar keeps room for the world's name. -->
					<span class="contents max-sm:hidden"><FindName bind:this={find} {editor} onfound={() => canvas?.focus()} /></span>
					<!-- History is of the changes made here and of the versions kept: where the world is only viewed there are neither. -->
					{#if editor.canEdit}
						<!-- A toggle, as the panel's button beside it is: it shows as pressed while its panel is open. -->
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Toggle
										{...props}
										bind:ref={historyToggle}
										aria-label={HISTORY_LABEL}
										class="px-0 max-sm:hidden"
										bind:pressed={() => sidePanel === 'history', (open) => setSidePanel(editor, 'history', open)}
									>
										<HistoryIcon />
									</Toggle>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content side="bottom">{HISTORY_LABEL}</Tooltip.Content>
						</Tooltip.Root>
					{/if}
					<!-- Quiet while its dialog is open: see the menu button. -->
					<span class="contents max-sm:hidden">
					<MenuButton label={EXPORT_LABEL} icon={DownloadIcon} quiet={exportOpen}>
						<DropdownMenu.Item onSelect={() => exportAs('image')}><ImageIcon />Export image...</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => exportAs('vector')}><PenToolIcon />Export SVG...</DropdownMenu.Item>
						{#if mayBackUp}
							<DropdownMenu.Separator />
							<DropdownMenu.Item onSelect={exportCurrent}><DownloadIcon />{BACKUP_LABEL}</DropdownMenu.Item>
						{/if}
					</MenuButton>
					</span>
				</div>
				<!-- A phone, where the world is only viewed, keeps its bar to what viewing it asks for. -->
				{#if editor.world.room}
					<div class="contents max-sm:hidden">
					<People room={editor.world.room} selfId={accountSession.account?.id ?? ''} marks={worldMarks} />
					{#if worldSharing}
						<!-- Someone who does not own the world may only see who is in it, and leave it. -->
						<Button variant="outline" onclick={() => (sharing = true)}>{worldSharing.isOwner ? 'Share' : 'Members'}</Button>
						<ShareDialog
							bind:open={sharing}
							worldName={editor.name}
							sharing={worldSharing}
							marks={worldMarks}
							selfId={accountSession.account?.id ?? ''}
							{worldWords}
							onleft={() => void goto(WORLDS_PATH)}
						/>
					{/if}
					</div>
				{:else if historyShut}
					<UnavailableButton variant="outline" unavailable={SHARE_SHUT} class="max-sm:hidden">Share</UnavailableButton>
				{/if}
			{/if}
		{/snippet}
	</EditorBar>
	<main class="relative flex-1 overflow-hidden">
		{#if current.status === 'ready'}
			<!-- The panel a button of the bar opens comes first after the bar, so the Tab key goes from the bar into it. -->
			{@const Panel = panelOf(current.editor.stage).component}
			<Panel editor={current.editor} />
			{#if sidePanel === 'style' && current.editor.canEdit}
				<StylePanel editor={current.editor} onclose={closeSidePanel} onsubtitle={() => current.status === 'ready' && current.editor.openWorldDetails({ edit: 'subtitle' })} />
			{/if}
			{#if sidePanel === 'history' && current.editor.canEdit}
				<HistoryPanel
					editor={current.editor}
					client={historyClient}
					versionsShut={historyShut}
					marks={worldMarks}
					selfId={accountSession.account?.id}
					keptDays={versionsKeptDays}
					onclose={closeSidePanel}
				/>
			{/if}
			<WorldDetails
				editor={current.editor}
				by={card?.member ? undefined : card?.owner.name}
				listedAs={card?.member ? undefined : card?.description}
				onrename={(name) => current.status === 'ready' && void rename(current.editor, name)}
			/>
			{#if roundOut}<RoundOutBar editor={current.editor} {roundOut} />{/if}
			<MapCanvas bind:this={canvas} editor={current.editor} {spaceHeld} onopened={fetchAhead} />
			<MeasureLabel editor={current.editor} />
			<!-- A phone's finger pans, pinches and selects: the tools are the mouse's and the pen's. -->
			{#if editorFits.current}<EditorToolbar editor={current.editor} />{/if}
			<ToolOptions editor={current.editor} />
			<EmptyWorld editor={current.editor} />
			<ScaleBar editor={current.editor} />
			<ZoomControls editor={current.editor} onkeys={editorFits.current ? () => (keysOpen = true) : undefined} />
			{#if current.editor.world.room}
				<Pointers editor={current.editor} room={current.editor.world.room} />
				<RoomNotices
					room={current.editor.world.room}
					editor={current.editor}
					onexport={mayBackUp ? exportCurrent : undefined}
					visitor={current.editor.world.byPublicLink === true}
					keptHere={current.editor.saveState !== 'failed'}
				/>
			{/if}
			<KeysDialog bind:open={keysOpen} editor={current.editor} />
			<ExportDialog
				bind:open={exportOpen}
				format={exportFormat}
				editor={current.editor}
				worldName={current.editor.name}
				{allowance}
				own={ownAllowance}
				{exporter}
			/>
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
