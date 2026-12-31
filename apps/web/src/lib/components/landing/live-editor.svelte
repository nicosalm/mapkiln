<!--
	The editor as the landing page holds it (PLAN D136): the landing page's world, with the tools
	that shape land, settle it, join it by roads and divide it into realms, and the zoom. It has no
	Details, styles, world size or export, and nothing shown there leads to them. The
	wheel scrolls the page until the visitor presses on the editor, and then zooms the map, as the
	editor's keys are theirs, until they press elsewhere. Loaded on its own, after the page has drawn.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { tinykeys } from 'tinykeys';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import { isControl, keepsKey } from '#lib/editor/key-guards.js';
	import MapCanvas from '#lib/editor/map-canvas.svelte';
	import { AREA_OPTION_KEYS, PLAIN_ZOOM_KEYS, SHORTCUTS } from '#lib/editor/shortcuts.js';
	import ToolOptions from '#lib/editor/tool-options.svelte';
	import { toolById } from '#lib/editor/tools.js';
	import { lookAtDemo } from '#lib/worlds/demo.js';
	import { demoEditor } from './demo-editor.svelte.js';
	import LandingControls from './landing-controls.svelte';
	import { LANDING_TOOLS, LATITUDE_SETTING, type OpeningFailure } from './landing-editor.js';

	/**
	 * `ondrawn`: the editor has drawn its first map, and stands in for the still. `onfailed`: it could
	 * not, and never will, for want of its engine or of a browser that can draw a map.
	 */
	let { ondrawn, onfailed }: { ondrawn?: () => void; onfailed?: (failure: OpeningFailure) => void } = $props();

	const SPACE = ' ';
	const UPDATING = { label: 'Updating the map', done: 'Map updated' };
	const editor = demoEditor();
	let root: HTMLDivElement;
	let canvas = $state<MapCanvas>();
	let sidePx = $state(0);
	/** Whether the visitor's last press on the page was on the editor. */
	let engaged = $state(false);
	let spaceHeld = $state(false);

	/** Whether the map has appeared. Until then its open sea would cover the still the page stands on. */
	let shown = $state(false);
	function show(): void {
		shown = true;
		ondrawn?.();
	}
	$effect(() => {
		if (editor.undrawn) onfailed?.('unloaded');
	});
	$effect(() => lookAtDemo(editor.view));
	const latitude = $derived(editor.settingStates.find(({ setting }) => setting.id === LATITUDE_SETTING)?.value);

	/** Whether a key pressed now is the editor's: it has the visitor's attention, and the key belongs to nothing else. */
	function heard(event: KeyboardEvent): boolean {
		const inside = root.contains(document.activeElement);
		return (engaged || inside) && !event.defaultPrevented && !keepsKey(event.target);
	}

	function run(action: () => void, { repeats = false } = {}) {
		return (event: KeyboardEvent) => {
			if (!heard(event)) return;
			event.preventDefault();
			if (!event.repeat || repeats) action();
		};
	}

	onMount(() => {
		const onPress = (event: PointerEvent) => {
			engaged = event.target instanceof Node && root.contains(event.target);
		};
		// Space held moves the map, as in the editor; on a control the keyboard is on, it presses it.
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== SPACE || !heard(event) || isControl(event.target)) return;
			event.preventDefault();
			spaceHeld = true;
		};
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === SPACE) spaceHeld = false;
		};
		const held = { repeats: true };
		const unbind = tinykeys(
			window,
			{
				...Object.fromEntries(
					LANDING_TOOLS.map((id) => [toolById(id).shortcut, run(() => (editor.tool = id))]),
				),
				...Object.fromEntries(
					AREA_OPTION_KEYS.map((key, index) => [
						key,
						run(() => editor.chooseToolOption(toolById(editor.tool), index)),
					]),
				),
				[SHORTCUTS.brushSmaller]: run(() => editor.resizeBrush(-1), held),
				[SHORTCUTS.brushLarger]: run(() => editor.resizeBrush(1), held),
				[SHORTCUTS.undo]: run(() => editor.undo(), held),
				[SHORTCUTS.redo]: run(() => editor.redo(), held),
				[SHORTCUTS.zoomIn]: run(() => editor.zoomIn(), held),
				[SHORTCUTS.zoomOut]: run(() => editor.zoomOut(), held),
				...Object.fromEntries(PLAIN_ZOOM_KEYS.in.map((key) => [key, run(() => editor.zoomIn(), held)])),
				...Object.fromEntries(PLAIN_ZOOM_KEYS.out.map((key) => [key, run(() => editor.zoomOut(), held)])),
				[SHORTCUTS.fit]: run(() => editor.fitWorld()),
				Escape: run(() => {
					if (!canvas?.cancelStroke()) editor.escape();
				}),
			},
			{ ignore: (event) => event.isComposing },
		);
		window.addEventListener('pointerdown', onPress, { capture: true });
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		return () => {
			unbind();
			window.removeEventListener('pointerdown', onPress, { capture: true });
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
		};
	});

</script>

<div bind:this={root} class="absolute inset-0">
	<div class={['absolute inset-0', !shown && 'invisible']}>
		<MapCanvas bind:this={canvas} {editor} {spaceHeld} takenPx={sidePx} embedded wheelZooms={engaged} onopened={show} onundrawable={() => onfailed?.('undrawable')} />
	</div>
	<ToolOptions {editor} />
	<LandingControls {editor} {latitude} onlatitude={(degrees) => editor.setSetting(LATITUDE_SETTING, degrees)} bind:sidePx />
	<LoadingBar since={editor.scene ? editor.waitingSince : undefined} label={UPDATING.label} done={UPDATING.done} readoutAt="bottom" />
</div>
