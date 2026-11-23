<script lang="ts">
	import { SITE } from '@map/shared';
	import { onMount } from 'svelte';
	import { tinykeys } from 'tinykeys';
	import ThemeMenu from '#lib/components/theme-menu.svelte';
	import { Editor } from '#lib/editor/editor.svelte.js';
	import EditorToolbar from '#lib/editor/editor-toolbar.svelte';
	import { workerDerive } from '#lib/editor/engine-client.js';
	import MapCanvas from '#lib/editor/map-canvas.svelte';
	import ScaleBar from '#lib/editor/scale-bar.svelte';
	import { SHORTCUTS } from '#lib/editor/shortcuts.js';
	import { TOOLS } from '#lib/editor/tools.js';
	import ZoomControls from '#lib/editor/zoom-controls.svelte';

	const editor = new Editor(workerDerive());
	let canvas = $state<MapCanvas>();
	let spaceHeld = $state(false);

	const SPACE = ' ';

	function isTyping(target: EventTarget | null): boolean {
		return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
	}

	function run(action: () => void) {
		return (event: KeyboardEvent) => {
			if (isTyping(event.target)) return;
			event.preventDefault();
			action();
		};
	}

	onMount(() => {
		const toolKeys = Object.fromEntries(TOOLS.map((tool) => [tool.shortcut, run(() => (editor.tool = tool.id))]));
		const unbind = tinykeys(window, {
			...toolKeys,
			[SHORTCUTS.undo]: run(() => editor.undo()),
			[SHORTCUTS.redo]: run(() => editor.redo()),
			[SHORTCUTS.zoomIn]: run(() => editor.zoomIn()),
			[SHORTCUTS.zoomOut]: run(() => editor.zoomOut()),
			[SHORTCUTS.fit]: run(() => editor.fitWorld()),
			[SHORTCUTS.brushSmaller]: run(() => editor.resizeBrush(-1)),
			[SHORTCUTS.brushLarger]: run(() => editor.resizeBrush(1)),
			Escape: run(() => canvas?.cancelStroke()),
		});
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === SPACE && !isTyping(event.target)) {
				event.preventDefault();
				spaceHeld = true;
			}
		};
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === SPACE) spaceHeld = false;
		};
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		return () => {
			unbind();
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
		};
	});
</script>

<svelte:head>
	<title>{SITE.name}</title>
</svelte:head>

<div class="flex h-full flex-col">
	<header class="flex h-12 shrink-0 items-center justify-between border-b px-3">
		<h1 class="text-sm font-semibold tracking-tight">{SITE.name}</h1>
		<ThemeMenu />
	</header>
	<main class="relative flex-1 overflow-hidden">
		<MapCanvas bind:this={canvas} {editor} {spaceHeld} />
		<EditorToolbar {editor} />
		<ScaleBar {editor} />
		<ZoomControls {editor} />
	</main>
</div>
