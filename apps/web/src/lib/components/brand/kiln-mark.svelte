<!--
	The kiln alone, the wordmark's last letter: it stands for the product where there is no
	room for its name. What it is in says what it does, so it is hidden from a screen reader.
-->
<script lang="ts">
	import { FLAME_CLASS } from './flame.js';

	let { class: className }: { class?: string } = $props();
</script>

<svg viewBox="0 0 114.94 102.65" aria-hidden="true" class={className}>
	<path fill="currentColor" d="M0 102.65L31.06 102.65L31.06 57.47C31.06 50.47 33.85 43.75 38.8 38.8C43.75 33.85 50.47 31.06 57.47 31.06C64.47 31.06 71.19 33.85 76.14 38.8C81.09 43.75 83.87 50.47 83.87 57.47L83.87 102.65L114.94 102.65L114.94 57.47C114.94 42.23 108.88 27.61 98.11 16.83C87.33 6.05 72.71 0 57.47 0C42.23 0 27.61 6.05 16.83 16.83C6.05 27.61 0 42.23 0 57.47Z" />
	<path class={FLAME_CLASS} d="M71.09 102.65C74.54 99.22 76.37 94.25 76.37 88.41C76.37 79.93 73.96 73.47 71.47 66.77C68.29 58.23 64.96 49.3 66.32 35.32C57.47 44.98 51.03 57.85 51.84 72.33C49.42 69.11 47.01 65.89 45.4 61.06C40.58 71.52 38.57 79.57 38.57 88.41C38.57 94.25 40.4 99.22 43.84 102.65L71.09 102.65Z" />
</svg>
