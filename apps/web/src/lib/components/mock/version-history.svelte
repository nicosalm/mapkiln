<!--
	A world's version history (PLAN M6, D87): the versions kept of it, made each night while it is
	worked on and by hand with "Save version as…", newest first, with who made each. One chosen
	can be restored, which is applied as a new change, so it can itself be undone. How far back it
	reaches follows the plan: 7 days on Free, all of it on Regular and Ultimate. A mock until M6,
	outlined in red: nothing is saved or restored. It stands in the stage panels' place, in their
	frame, and the editor opens one or the other, never both.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { MOCK_PEOPLE } from '../../account/mock-collab';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE } from '../../styles/surfaces.js';
	import { EYEBROW } from '../../styles/type.js';
	import Avatar from '../account/avatar.svelte';
	import { TODO_FRAME } from '../site/todo.js';
	import TodoNote from '../site/todo-note.svelte';
	import { Button } from '../ui/button/index.js';

	let { onclose }: { onclose: () => void } = $props();

	const owner = MOCK_PEOPLE[0];
	const editor = MOCK_PEOPLE[1];
	/** Versions as the panel will list them, newest first; a named one is saved by hand. */
	const VERSIONS = [
		{ id: 'now', name: 'Current', when: 'Now', by: undefined, named: false },
		{ id: 'v4', name: 'Version name', when: 'Today, 9:40', by: owner, named: true },
		{ id: 'v3', name: 'Daily', when: 'Yesterday, 23:00', by: undefined, named: false },
		{ id: 'v2', name: 'Daily', when: '28 Nov, 23:00', by: undefined, named: false },
		{ id: 'v1', name: 'Version name', when: '26 Nov, 16:12', by: editor, named: true },
	];

	let chosen = $state('now');
</script>

<aside class="{PANEL} {PANEL_DOCK} z-20 {TODO_FRAME}" aria-labelledby="version-history">
	<div class={PANEL_HEADER}>
		<h2 id="version-history" class={PANEL_TITLE}>Version history</h2>
		<Button variant="ghost" size="icon" aria-label="Close version history" onclick={onclose}><XIcon /></Button>
	</div>
	<div class="{PANEL_BODY} flex-1">
		<Button variant="outline">Save version as…</Button>
		<section aria-labelledby="versions" class="flex flex-col gap-3">
			<h3 id="versions" class="text-fg-muted {EYEBROW}">Versions</h3>
			<ul class="-mx-2 flex flex-col">
				{#each VERSIONS as version (version.id)}
					<li>
						<button
							type="button"
							class={[
								'focus-visible:ring-focus-ring/50 flex w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none focus-visible:ring-3',
								chosen === version.id ? 'bg-muted' : 'hover:bg-muted/60',
							]}
							aria-pressed={chosen === version.id}
							onclick={() => (chosen = version.id)}
						>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class={['truncate text-sm font-medium', version.named && 'text-danger-text']}>{version.name}</span>
								<span class="text-fg-muted text-xs">{version.when}</span>
							</span>
							{#if version.by}
								<Avatar name={version.by.name} photo={version.by.photo} tooltip={false} />
							{/if}
						</button>
					</li>
				{/each}
			</ul>
		</section>
		<TodoNote>Free keeps 7 days of history. Regular and Ultimate keep all of it (D87). Version history arrives in M6.</TodoNote>
	</div>
	{#if chosen !== 'now'}
		<div class="flex flex-col gap-2 border-t p-3">
			<Button>Restore this version</Button>
			<p class="text-fg-muted text-xs">Restoring adds it as a new change, so you can undo it.</p>
		</div>
	{/if}
</aside>
