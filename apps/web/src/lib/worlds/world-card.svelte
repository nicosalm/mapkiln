<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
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
		onrename: () => void;
		onexport: () => void;
		ondelete: () => void;
	} = $props();

	const backup = $derived(backupStatus(world, now));
</script>

<article class="bg-surface-raised hover:border-border-strong group relative flex flex-col rounded-lg border transition-colors">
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
			<p class={['text-xs', backup.stale ? 'text-fg' : 'text-fg-muted']}>{backup.label}</p>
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
				<DropdownMenu.Item onSelect={onrename}><PencilIcon />Rename</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={onexport}><DownloadIcon />Export backup</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item variant="destructive" onSelect={ondelete}><TrashIcon />Delete</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
</article>
