<!--
	What the editor says over the map about a cloud world's connection (PLAN D42, D89, D100): a
	world that cannot reach its room, a tab that let go of it while hidden, edits the room would
	not keep, a newer app needed, and a world opened only to view. One at a time, the most pressing
	first, on the surface the panels and the toasts share. It stands at the top of the map, and one
	row down while the tool in hand shows its options there, so it never lies over them.
-->
<script lang="ts" module>
	/** A connection that drops and comes back within this long is not worth a notice. */
	export const OFFLINE_NOTICE_MS = 3_000;
</script>

<script lang="ts">
	import { SITE } from '@map/shared';
	import { Button } from '../components/ui/button/index.js';
	import { FLOAT_CARD } from '../styles/surfaces.js';
	import type { RoomConnection } from '../sync/room-connection.svelte';
	import type { Editor } from './editor.svelte';
	import MapTopRow from './map-top-row.svelte';
	import { toolById } from './tools';

	let {
		room,
		editor,
		onexport,
		visitor = false,
		keptHere = true,
	}: {
		room: RoomConnection;
		/** The editor the notice stands over, where it is one: its tool's options keep the top row. */
		editor?: Editor;
		/**
		 * Exports the world as it stands here, for someone who may take a backup of it: whoever may
		 * edit it. Left out for someone who could only view it, who has made no changes to keep.
		 */
		onexport?: () => void;
		/** Whether the world was opened by its public link or from the gallery, by no one in it. */
		visitor?: boolean;
		/** Whether this browser keeps the person's changes; not once a write to it was lost. */
		keptHere?: boolean;
	} = $props();

	interface Notice {
		text: string;
		action?: { label: string; run: () => void };
	}

	const KEPT = ' Your changes are kept on this computer.';
	const NOT_KEPT = ' Your latest changes could not be saved on this computer.';

	let offlineLong = $state(false);
	const optionsShown = $derived(editor !== undefined && editor.toolOptions(toolById(editor.tool)).length > 0);

	$effect(() => {
		if (room.state.connection !== 'connecting') {
			offlineLong = false;
			return;
		}
		const timer = setTimeout(() => {
			offlineLong = true;
		}, OFFLINE_NOTICE_MS);
		return () => clearTimeout(timer);
	});

	const notice = $derived.by((): Notice | undefined => {
		const state = room.state;
		const reload = { label: 'Reload', run: () => location.reload() };
		const exportThem = onexport && { label: 'Export a backup', run: onexport };
		const kept = !onexport ? '' : keptHere ? KEPT : NOT_KEPT;
		if (state.connection === 'refused') {
			if (state.refusal === 'update-app') return { text: `A new version of ${SITE.name} is out.`, action: reload };
			if (state.refusal === 'server-behind') return { text: `${SITE.name} is being updated. Reload in a minute.`, action: reload };
			if (state.refusal === 'unauthorized') return { text: `You were signed out.${kept}`, action: reload };
			return { text: `You can no longer open this world.${kept}`, action: exportThem };
		}
		if (state.rejection === 'read-only') {
			return { text: 'Your changes weren’t saved because you can no longer edit this world.', action: exportThem };
		}
		if (state.rejection === 'too-large') {
			return { text: 'This world has reached its size limit, so your latest changes weren’t saved.', action: exportThem };
		}
		if (state.connection === 'paused') {
			return { text: 'This tab disconnected after a period of inactivity.', action: { label: 'Reconnect', run: () => room.reconnect() } };
		}
		if (offlineLong) {
			if (!onexport) return { text: 'Offline.' };
			if (!keptHere) return { text: `Offline.${NOT_KEPT}`, action: exportThem };
			return { text: 'Offline. Your changes are kept on this computer and sync when you’re back online.' };
		}
		// Said to someone in the world, who can ask its owner. A visitor is in no one's world.
		if (state.role === 'viewer' && !visitor) return { text: 'You have view access. Ask the owner for edit access.' };
		return undefined;
	});
</script>

{#if notice}
	<MapTopRow viewport={editor?.viewport} second={optionsShown} class="z-20" role="status">
		<div class="{FLOAT_CARD} text-fg flex h-10 items-center gap-3 pr-1.5 pl-3 text-sm whitespace-nowrap">
			<span class="pr-1.5">{notice.text}</span>
			{#if notice.action}
				<Button size="sm" onclick={notice.action.run}>{notice.action.label}</Button>
			{/if}
		</div>
	</MapTopRow>
{/if}
