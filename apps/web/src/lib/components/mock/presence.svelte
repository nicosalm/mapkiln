<!--
	Who else is in the world (PLAN M5, the world's room): their avatars in the bar, the one at the
	front last to move. A mock until M5, outlined in red.
-->
<script lang="ts">
	import { shownMark } from '../../account/mock-account';
	import { MOCK_PEOPLE, ROLE_LABELS } from '../../account/mock-collab';
	import Avatar from '../account/avatar.svelte';
	import { TODO_FRAME } from '../site/todo.js';

	const others = MOCK_PEOPLE.slice(1);
</script>

<ul class="flex -space-x-1.5 rounded-full {TODO_FRAME}" aria-label="People in this world">
	{#each others as person (person.name)}
		<li class="ring-surface rounded-full ring-2" title="{person.name}, {ROLE_LABELS[person.role].toLowerCase()}">
			<Avatar name={person.name} photo={person.photo} mark={shownMark(person.marks)} tooltip={false} />
		</li>
	{/each}
</ul>
