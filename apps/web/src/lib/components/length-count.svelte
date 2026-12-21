<!--
	How much of a field's limit a value takes, under the field: shown once the value nears the
	limit, and in the danger color once it reaches it, so a field that stops taking keys says why.
-->
<script lang="ts">
	let { id, value, max }: { id: string; value: string; max: number } = $props();

	/** How near the limit the count appears, as a share of it. */
	const NEAR_SHARE = 0.8;
	const length = $derived([...value].length);
</script>

<span {id} class={['shrink-0 text-xs whitespace-nowrap tabular-nums', length >= max ? 'text-danger-text' : 'text-fg-muted', length < max * NEAR_SHARE && 'sr-only']}>
	{length}/{max} characters
</span>
