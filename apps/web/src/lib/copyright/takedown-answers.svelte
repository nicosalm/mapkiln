<!--
	The worlds of the person signed in that stand taken down for copyright (PLAN D92), each with its
	counter-notice to sign. With none, there is nothing to show.
-->
<script lang="ts">
	import type { SupabaseClient } from '@supabase/supabase-js';
	import { onMount } from 'svelte';
	import { type CopyrightTakedown, myCopyrightTakedowns } from './notices';
	import TakedownAnswer from './takedown-answer.svelte';

	let { client }: { client: SupabaseClient } = $props();

	let takedowns = $state.raw<CopyrightTakedown[]>([]);

	async function read() {
		takedowns = await myCopyrightTakedowns(client);
	}

	onMount(() => {
		void read().catch(() => undefined);
	});
</script>

{#each takedowns as takedown (takedown.worldId)}
	<TakedownAnswer {client} {takedown} onanswered={read} />
{/each}
