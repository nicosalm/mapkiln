<!--
	The editor's keys set out in groups (`key-list.ts`): what each does, then its keys as caps,
	called what the keyboard in use calls them. In as many columns as its place has room for,
	which the place says. On a page of the site each group is a tile (PLAN D131), its name in a bar
	over rows set apart by rules, so every key stands on its action's line.
-->
<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import { PAGE_CARD } from '#lib/styles/surfaces.js';
	import { EYEBROW } from '#lib/styles/type.js';
	import type { KeyGroup } from './key-list';
	import ShortcutHint from './shortcut-hint.svelte';
	import { keyedParts, keyName } from './shortcuts';

	let {
		groups,
		id = 'keys',
		class: columns,
		framed = false,
	}: {
		groups: readonly KeyGroup[];
		/** What the groups' headings are known by, where a page holds more than one list. */
		id?: string;
		/** The columns the groups run in: `sm:columns-2`. */
		class: string;
		/** Each group a tile, as a page of the site sets it. */
		framed?: boolean;
	} = $props();
</script>

<div class="gap-x-10 {columns}">
	{#each groups as group (group.id)}
		<section aria-labelledby="{id}-{group.id}" class={['break-inside-avoid', framed ? `${PAGE_CARD} mb-4 overflow-hidden` : 'mb-5']}>
			<h3 id="{id}-{group.id}" class={framed ? 'bg-surface border-b px-4 py-2 text-sm font-semibold' : `text-fg-muted ${EYEBROW}`}>{group.label}</h3>
			<dl class={framed ? 'flex flex-col text-sm' : 'mt-2 flex flex-col gap-1.5'}>
				{#each group.entries as entry (entry.label)}
					<div class={['flex items-center justify-between gap-4', framed && 'border-b px-4 py-1.5 last:border-b-0']}>
						<dt>{entry.label}</dt>
						<dd class="flex shrink-0 items-center gap-1">
							{#if entry.binding}
								{#if entry.plain}<Kbd.Root>{entry.plain}</Kbd.Root><span class="text-fg-muted text-xs">or</span>{/if}
								<ShortcutHint binding={entry.binding} />
								{#if entry.also}<span class="text-fg-muted text-xs">or</span><ShortcutHint binding={entry.also} />{/if}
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
