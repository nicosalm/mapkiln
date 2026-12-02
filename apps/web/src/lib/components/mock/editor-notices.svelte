<!--
	The notices the editor will show over the map once worlds sync (PLAN M5): offline, an idle tab
	disconnected (D89), edits the server refused kept for export (D100), a new version out (D42),
	a world opened to view only, and a guest's offer after real work (D100), on the surface the
	panels and the toasts share. A red picker at the
	foot of the map previews each in turn. A mock: nothing here connects, reloads or exports.
-->
<script lang="ts">
	import { MOCK_NOTICES, type MockNotice, NOTICE_LABELS } from '../../account/mock-collab';
	import { FROSTED } from '../../styles/surfaces.js';
	import { TODO_FRAME } from '../site/todo.js';
	import { Button } from '../ui/button/index.js';
	import * as ToggleGroup from '../ui/toggle-group/index.js';

	let shown = $state<MockNotice>('none');

	const NOTICES: Record<Exclude<MockNotice, 'none'>, { text: string; actions: string[] }> = {
		offline: { text: 'Offline. Your changes are kept on this computer and sync when you’re back online.', actions: [] },
		idle: { text: 'This tab stopped syncing while it was left alone.', actions: ['Reconnect'] },
		refused: { text: '3 changes weren’t saved because you can no longer edit this world.', actions: ['Export them'] },
		update: { text: 'A new version of MapKiln is out.', actions: ['Reload'] },
		viewer: { text: 'You can view this world. Its owner can let you edit it.', actions: [] },
		guest: { text: 'This world is kept only on this computer.', actions: ['Sign up', 'Export a backup'] },
	};
	const notice = $derived(shown === 'none' ? undefined : NOTICES[shown]);
</script>

{#if notice}
	<div class="absolute top-3 left-1/2 z-20 -translate-x-1/2" role="status">
		<div class="bg-surface-raised text-fg flex h-10 items-center gap-3 rounded-lg border pr-1.5 pl-3 text-sm whitespace-nowrap shadow-md {TODO_FRAME}">
			<span class="pr-1.5">{notice.text}</span>
			{#each notice.actions as action, i (action)}
				<Button size="sm" variant={i === 0 ? 'default' : 'outline'}>{action}</Button>
			{/each}
		</div>
	</div>
{/if}

<div class="absolute bottom-3 left-1/2 z-20 -translate-x-1/2">
	<div class="{FROSTED} flex items-center gap-3 rounded-md border px-3 py-1.5 {TODO_FRAME}">
		<span class="text-danger-text text-xs font-medium" id="mock-notice">Mock notice</span>
		<ToggleGroup.Root
			type="single"
			size="sm"
			value={shown}
			onValueChange={(value) => {
				if (value) shown = value as MockNotice;
			}}
			aria-labelledby="mock-notice"
		>
			{#each MOCK_NOTICES as option (option)}
				<ToggleGroup.Item value={option} class="text-xs">{NOTICE_LABELS[option]}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</div>
</div>
