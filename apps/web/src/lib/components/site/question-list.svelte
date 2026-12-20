<!-- Questions on a site page as a ruled list, each question over its answer (PLAN D131). -->
<script lang="ts">
	import LinkedText, { type TextLink } from './linked-text.svelte';

	let { items }: { items: readonly { q: string; a: string; link?: TextLink }[] } = $props();
</script>

<dl class="flex flex-col border-t">
	{#each items as item (item.q)}
		<div class="flex flex-col gap-1 border-b py-3">
			<dt class="font-semibold">{item.q}</dt>
			<dd class="text-fg-muted leading-relaxed text-pretty"><LinkedText text={item.a} link={item.link} /></dd>
		</div>
	{/each}
</dl>
