<!-- A small chip of a color beside what has it. Decoration: the words beside it name the color. -->
<script lang="ts">
	let { color }: { color: string | undefined } = $props();
</script>

<span class="bg-swatch inset-shadow-swatch size-4 shrink-0 rounded-sm" style:--swatch={color} aria-hidden="true"></span>
