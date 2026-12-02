<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import UsersIcon from '@lucide/svelte/icons/users';
	import type { Role } from '@map/sync';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { backupStatus } from './backup-status';
	import { relativeTime } from './relative-time';
	import type { WorldSummary } from './world-list';

	let {
		world,
		now,
		preview,
		onrest,
		onleave,
		onpress,
		onrename,
		onexport,
		ondelete,
		cloud = false,
		shared,
		mock,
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
		onexport: () => void;
		/** Deletes a guest's world, or moves a cloud world to the trash; absent where neither may be done. */
		ondelete?: () => void;
		/** Kept in the account rather than this browser: it needs no backup nudge (PLAN D36). */
		cloud?: boolean;
		/** Someone else's world shared with this person: whose it is, and what they may do. */
		shared?: { ownerName?: string; role: Role };
		/** How the world is shared and who is in it, drawn in red until M5 (PLAN D41, D86). */
		mock?: { sharing: string; people: number };
		/** Opens the mock share dialog, until M5. */
		onshare?: () => void;
	} = $props();

	const backup = $derived(backupStatus(world, now));
	const SHARED_ROLES: Record<Role, string> = { owner: 'you own it', editor: 'you can edit', viewer: 'you can view' };
	const sharedLine = $derived(
		shared && `${shared.ownerName ? `${shared.ownerName}’s` : 'Shared'}, ${SHARED_ROLES[shared.role]}`,
	);
</script>

<article class="bg-surface hover:border-border-strong group relative flex flex-col rounded-lg border transition-colors">
	<a
		href="/w/{world.id}"
		class="flex flex-1 flex-col rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50"
		onpointerenter={onrest}
		onfocus={onrest}
		onpointerleave={onleave}
		onblur={onleave}
		onpointerdown={onpress}
	>
		<!-- The world's map, as last drawn; a world not opened here yet has none to show. -->
		<div class="bg-surface-sunken aspect-2/1 overflow-hidden rounded-t-lg border-b" data-slot="world-preview">
			{#if preview}
				<img src={preview} alt="" class="size-full object-cover" draggable="false" />
			{/if}
		</div>
		<div class="flex flex-col gap-1 p-4 pr-12">
			<h2 class="truncate text-sm font-medium">{world.name}</h2>
			<p class="text-fg-muted text-xs">Edited {relativeTime(world.updatedAt, now)}</p>
			{#if sharedLine}
				<p class="text-fg-muted text-xs">{sharedLine}</p>
			{:else if !cloud}
				<p class={['text-xs', backup.stale ? 'text-fg' : 'text-fg-muted']}>{backup.label}</p>
			{/if}
			{#if mock}
				<p class="text-danger-text flex items-center gap-1.5 text-xs">
					<span class="flex -space-x-1" aria-hidden="true">
						{#each { length: mock.people } as _, i (i)}
							<span class="border-danger bg-surface size-3.5 rounded-full border border-dashed"></span>
						{/each}
					</span>
					{mock.sharing}, {mock.people === 1 ? 'only you' : `${mock.people} people`}
				</p>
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
			<DropdownMenu.Content align="end">
				{#if onshare}
					<DropdownMenu.Item class="text-danger-text" onSelect={onshare}><UsersIcon />Share (mock)</DropdownMenu.Item>
				{/if}
				{#if onrename}<DropdownMenu.Item onSelect={onrename}><PencilIcon />Rename</DropdownMenu.Item>{/if}
				<DropdownMenu.Item onSelect={onexport}><DownloadIcon />Export backup</DropdownMenu.Item>
				{#if ondelete}
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onSelect={ondelete}><TrashIcon />{cloud ? 'Move to trash' : 'Delete'}</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
</article>
