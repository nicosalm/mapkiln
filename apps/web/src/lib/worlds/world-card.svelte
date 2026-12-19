<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import UsersIcon from '@lucide/svelte/icons/users';
	import type { Role } from '@map/sync';
	import Busy from '#lib/components/busy.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { MENU_WIDTH, PAGE_CARD } from '#lib/styles/surfaces.js';
	import { backupStatus } from './backup-status';
	import { relativeTime } from './relative-time';
	import type { WorldSummary } from './world-list';
	import WorldPicture from './world-picture.svelte';

	let {
		world,
		now,
		preview,
		onrest,
		onleave,
		onpress,
		onrename,
		onexport,
		exporting = false,
		ondelete,
		cloud = false,
		shared,
		sharingLine,
		onshare,
	}: {
		world: WorldSummary;
		now: number;
		/** The address of the world's picture, in the color scheme the page is shown in. */
		preview?: string;
		/**
		 * The pointer or the keyboard has come to the card, has left it, or has pressed it: what
		 * says that the world is about to be opened, before the click that opens it.
		 */
		onrest?: () => void;
		onleave?: () => void;
		onpress?: () => void;
		/** Absent where the person may not rename it (a viewer of someone else's world). */
		onrename?: () => void;
		/** Downloads a backup; absent where the person only views the world, and takes no copy of it. */
		onexport?: () => void;
		/** Whether a backup of the world is being made. */
		exporting?: boolean;
		/** Deletes a guest's world, or moves a cloud world to the trash; absent where neither may be done. */
		ondelete?: () => void;
		/** Kept in the account rather than this browser: it needs no backup nudge (PLAN D36). */
		cloud?: boolean;
		/** Someone else's world shared with this person: whose it is, and what they may do. */
		shared?: { ownerName?: string; role: Role };
		/** How a cloud world is shared, in a line: who else can see it, and who is in it. */
		sharingLine?: string;
		/** Opens the share dialog, for a cloud world. */
		onshare?: () => void;
	} = $props();

	const backup = $derived(backupStatus(world, now));
	const SHARED_ROLES: Record<Role, string> = { owner: 'you own it', editor: 'you can edit', viewer: 'you can view' };
	const sharedLine = $derived(
		shared && `${shared.ownerName ? `${shared.ownerName}’s` : 'Shared'}, ${SHARED_ROLES[shared.role]}`,
	);
</script>

<article class="{PAGE_CARD} hover:border-fg-muted group relative flex flex-col transition-colors">
	<a
		href="/w/{world.id}"
		class="flex flex-1 flex-col rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50"
		onpointerenter={onrest}
		onfocus={onrest}
		onpointerleave={onleave}
		onblur={onleave}
		onpointerdown={onpress}
	>
		<WorldPicture {preview} />
		<div class="flex flex-col gap-1 p-4 pr-12">
			<h2 class="truncate text-sm font-medium">{world.name}</h2>
			<p class="text-fg-muted text-xs">Edited {relativeTime(world.updatedAt, now)}</p>
			{#if exporting}
				<p class="text-fg-muted text-xs" role="status"><Busy>Exporting</Busy></p>
			{:else if sharedLine}
				<p class="text-fg-muted text-xs">{sharedLine}</p>
			{:else if !cloud}
				<p class={['text-xs', backup.stale ? 'text-fg' : 'text-fg-muted']}>{backup.label}</p>
			{/if}
			{#if sharingLine}
				<p class="text-fg-muted text-xs">{sharingLine}</p>
			{/if}
		</div>
	</a>
	<div class="absolute right-2 bottom-2">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" aria-label="Options for {world.name}">
						<EllipsisIcon />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class={MENU_WIDTH}>
				{#if onshare}
					<DropdownMenu.Item onSelect={onshare}><UsersIcon />{shared ? 'Members' : 'Share'}</DropdownMenu.Item>
				{/if}
				{#if onrename}<DropdownMenu.Item onSelect={onrename}><PencilIcon />Rename</DropdownMenu.Item>{/if}
				{#if onexport}<DropdownMenu.Item onSelect={onexport}><DownloadIcon />Export backup</DropdownMenu.Item>{/if}
				{#if ondelete}
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onSelect={ondelete}><TrashIcon />{cloud ? 'Move to trash' : 'Delete'}</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
</article>
