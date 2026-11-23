<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import { shortcutKeys } from './shortcuts';

	let { binding }: { binding: string } = $props();
</script>

<Kbd.Group>
	{#each shortcutKeys(binding) as key (key)}
		<Kbd.Root>{key}</Kbd.Root>
	{/each}
</Kbd.Group>
