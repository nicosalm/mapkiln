<!--
	What the editor says over the map about a cloud world's connection (PLAN D42, D89, D100): a
	world that cannot reach its room, a tab that let go of it while hidden, edits the room would
	not keep, a newer app needed, and a world opened only to view. One at a time, the most pressing
	first, on the surface the panels and the toasts share.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { Button } from '../components/ui/button/index.js';
	import type { RoomConnection } from '../sync/room-connection.svelte';

	let { room, onexport }: { room: RoomConnection; onexport: () => void } = $props();

	/** A connection that drops and comes back within this long is not worth a notice. */
	const OFFLINE_NOTICE_MS = 3_000;

	interface Notice {
		text: string;
		action?: { label: string; run: () => void };
	}

	let offlineLong = $state(false);

	$effect(() => {
		const reaching = room.state.connection === 'connecting' && room.state.synced;
		if (!reaching) {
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
		const exportThem = { label: 'Export them', run: onexport };
		if (state.connection === 'refused') {
			if (state.refusal === 'update-app') return { text: `A new version of ${SITE.name} is out.`, action: reload };
			if (state.refusal === 'server-behind') return { text: `${SITE.name} is being updated. Reload in a minute.`, action: reload };
			if (state.refusal === 'unauthorized') return { text: 'You were signed out. Your changes are kept on this computer.', action: reload };
			return { text: 'You can no longer open this world. Your changes are kept on this computer.', action: exportThem };
		}
		if (state.rejection === 'read-only') {
			return { text: 'Your changes weren’t saved because you can no longer edit this world.', action: exportThem };
		}
		if (state.rejection === 'too-large') {
			return { text: 'This world has reached its size limit, so your latest changes weren’t saved.', action: exportThem };
		}
		if (state.connection === 'paused') {
			return { text: 'This tab stopped syncing while it was left alone.', action: { label: 'Reconnect', run: () => room.reconnect() } };
		}
		if (offlineLong) return { text: 'Offline. Your changes are kept on this computer and sync when you’re back online.' };
		if (state.role === 'viewer') return { text: 'You can view this world. Its owner can let you edit it.' };
		return undefined;
	});
</script>

{#if notice}
	<div class="absolute top-3 left-1/2 z-20 -translate-x-1/2" role="status">
		<div class="bg-surface-raised text-fg flex h-10 items-center gap-3 rounded-lg border pr-1.5 pl-3 text-sm whitespace-nowrap shadow-md">
			<span class="pr-1.5">{notice.text}</span>
			{#if notice.action}
				<Button size="sm" onclick={notice.action.run}>{notice.action.label}</Button>
			{/if}
		</div>
	</div>
{/if}
