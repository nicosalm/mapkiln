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
		onrename,
		onexport,
		ondelete,
	}: {
		world: WorldSummary;
		now: number;
		onrename: () => void;
		onexport: () => void;
		ondelete: () => void;
	} = $props();

	const backup = $derived(backupStatus(world, now));
</script>

<article class="bg-surface-raised hover:border-border-strong group relative flex flex-col rounded-lg border transition-colors">
	<a
		href="/w/{world.id}"
		class="flex flex-1 flex-col gap-1 rounded-lg p-4 pr-12 outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50"
	>
		<h2 class="truncate text-sm font-medium">{world.name}</h2>
		<p class="text-fg-muted text-xs">Edited {relativeTime(world.updatedAt, now)}</p>
		<p class={['text-xs', backup.stale ? 'text-fg' : 'text-fg-muted']}>{backup.label}</p>
	</a>
	<div class="absolute top-2 right-2">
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
