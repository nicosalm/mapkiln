<script lang="ts">
	import ThemeMenu from '#lib/components/theme-menu.svelte';

	const appName = 'Map maker';
</script>

<svelte:head>
	<title>{appName}</title>
</svelte:head>

<div class="flex h-full flex-col">
	<header class="flex h-12 items-center justify-between border-b px-3">
		<h1 class="text-sm font-medium">{appName}</h1>
		<ThemeMenu />
	</header>
	<main class="bg-surface-sunken flex-1" aria-label="Map canvas"></main>
</div>
