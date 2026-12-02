<!--
	Worlds other people have shared with this one, to view or to edit: the second set on the
	worlds page. Its copy is R1's; the cards it will hold arrive with accounts (PLAN M5), and until
	then it holds its place with nothing in it that looks as if it could be pressed.
-->
<script lang="ts">
	import { MOCK_M5 } from '../account/mock-collab';
	import Avatar from '../components/account/avatar.svelte';
	import { TODO_FRAME } from '../components/site/todo.js';
	import TodoNote from '../components/site/todo-note.svelte';
</script>

<section aria-labelledby="shared-worlds" class="flex flex-col gap-6">
	<div class="flex flex-col gap-1">
		<h2 id="shared-worlds" class="text-2xl font-semibold tracking-tight">Shared with you</h2>
		<p class="text-fg-muted text-sm">Worlds others have invited you to, to view or to edit.</p>
	</div>
	{#if !MOCK_M5}
	<div class="bg-surface flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center">
		<p class="font-medium">Nothing is shared with you yet</p>
		<p class="text-fg-muted max-w-md text-sm">When someone invites you to a world, it shows here.</p>
	</div>
	{/if}
	{#if MOCK_M5}
		<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Mock worlds shared with you">
			<li class="bg-surface flex flex-col rounded-lg border {TODO_FRAME}">
				<div class="bg-surface-sunken aspect-2/1 rounded-t-lg border-b"></div>
				<div class="flex items-center gap-3 p-4">
					<Avatar name="Alex Moreno" />
					<div class="flex min-w-0 flex-col">
						<span class="text-danger-text truncate text-sm font-medium">World name</span>
						<span class="text-danger-text text-xs">Alex Moreno’s, you can edit</span>
					</div>
				</div>
			</li>
		</ul>
	{/if}
	<TodoNote>Worlds others share with you to view or to edit, each card with its owner and your role (D70; M5).</TodoNote>
</section>
