<!--
	How far a page that moves on by itself is through what it shows: an ember bar along the foot of
	the tab, latitude or style shown, filling until it moves on. Its parent is `relative` and clips it.
-->
<script lang="ts">
	let { fraction }: { fraction: number } = $props();
</script>

<span
	class="dwell bg-primary pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left"
	style:transform="scaleX({fraction})"
	aria-hidden="true"
></span>
