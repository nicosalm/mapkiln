<!-- The pointers of the others editing the world, each with their name (PLAN M5). A mock, outlined in red. -->
<script lang="ts">
	import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
	import { MOCK_PEOPLE } from '../../account/mock-collab';
	import { TODO_FRAME } from '../site/todo.js';

	const pointing = MOCK_PEOPLE.filter((person) => person.pointer);
</script>

{#each pointing as person (person.name)}
	<div
		class="pointer-events-none absolute z-10 flex items-start"
		style:left="{(person.pointer?.x ?? 0) * 100}%"
		style:top="{(person.pointer?.y ?? 0) * 100}%"
		aria-hidden="true"
	>
		<MousePointer2Icon class="text-mark-staff fill-mark-staff size-5" />
		<span class="bg-mark-staff text-fg-on-accent mt-4 rounded-md px-2 py-0.5 text-xs font-medium {TODO_FRAME}">{person.name}</span>
	</div>
{/each}
