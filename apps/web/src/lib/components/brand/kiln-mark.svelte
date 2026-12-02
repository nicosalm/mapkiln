<!--
	The kiln alone, the wordmark's last letter: it stands for the product where there is no
	room for its name. What it is in says what it does, so it is hidden from a screen reader.
-->
<script lang="ts">
	import Kiln from './kiln.svelte';

	let { class: className }: { class?: string } = $props();
</script>

<svg viewBox="0 0 114.94 102.65" aria-hidden="true" class={className}>
	<Kiln />
</svg>
