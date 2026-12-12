<!--
	The editor's keys set out in groups (`key-list.ts`): what each does, then its keys as caps,
	called what the keyboard in use calls them. In as many columns as its place has room for,
	which the place says.
-->
<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import type { KeyGroup } from './key-list';
	import ShortcutHint from './shortcut-hint.svelte';
	import { keyedParts, keyName } from './shortcuts';

	let {
		groups,
		id = 'keys',
		class: columns,
	}: {
		groups: readonly KeyGroup[];
		/** What the groups' headings are known by, where a page holds more than one list. */
		id?: string;
		/** The columns the groups run in: `sm:columns-2`. */
		class: string;
	} = $props();
</script>

<div class="gap-x-10 {columns}">
	{#each groups as group (group.id)}
		<section aria-labelledby="{id}-{group.id}" class="mb-5 break-inside-avoid">
			<h3 id="{id}-{group.id}" class="font-semibold">{group.label}</h3>
			<dl class="mt-1.5 flex flex-col gap-1.5">
				{#each group.entries as entry (entry.label)}
					<div class="flex items-center justify-between gap-4">
						<dt>{entry.label}</dt>
						<dd class="flex shrink-0 items-center gap-1">
							{#if entry.binding}
								<ShortcutHint binding={entry.binding} />
							{:else if entry.keys}
								{#each keyedParts(entry.keys) as part, index (index)}
									{#if 'key' in part}
										<Kbd.Root>{keyName(part.key)}</Kbd.Root>
									{:else if part.text.trim()}
										<span class="text-fg-muted text-xs">{part.text.trim()}</span>
									{/if}
								{/each}
							{/if}
						</dd>
					</div>
				{/each}
			</dl>
		</section>
	{/each}
</div>
