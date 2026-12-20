<!--
	The editor as the landing page holds it (PLAN D94): the landing page's world, with the Terrain
	stage's brushes and the zoom, and nothing that names, places, styles, resizes or exports. The
	wheel scrolls the page until the visitor presses on the editor, and then zooms the map, as the
	editor's keys are theirs, until they press elsewhere. Loaded on its own, after the page has drawn.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { tinykeys } from 'tinykeys';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import EditorToolbar from '#lib/editor/editor-toolbar.svelte';
	import { isControl, keepsKey } from '#lib/editor/key-guards.js';
	import MapCanvas from '#lib/editor/map-canvas.svelte';
	import { AREA_OPTION_KEYS, SHORTCUTS } from '#lib/editor/shortcuts.js';
	import ToolOptions from '#lib/editor/tool-options.svelte';
	import { toolById } from '#lib/editor/tools.js';
	import ZoomControls from '#lib/editor/zoom-controls.svelte';
	import { lookAtDemo } from '#lib/worlds/demo.js';
	import { demoEditor } from './demo-editor.js';
	import { LANDING_TOOLS, LATITUDE_SETTING } from './landing-editor.js';
	import LatitudeChoice from './latitude-choice.svelte';

	/** `ondrawn`: the editor has drawn its first map, and stands in for the still. */
	let { ondrawn }: { ondrawn?: () => void } = $props();

	const SPACE = ' ';
	const UPDATING = { label: 'Updating the map', done: 'Map updated' };
	const editor = demoEditor();
	let root: HTMLDivElement;
	/** Whether the visitor's last press on the page was on the editor. */
	let engaged = $state(false);
	let spaceHeld = $state(false);

	/**
	 * Whether the map has drawn its first frame. Until then the canvas stays hidden: the renderer
	 * fills it with open sea at once, which would cover the still the page stands on.
	 */
	let shown = $state(false);
	$effect(() => {
		if (!editor.scene || shown) return;
		// The scene is drawn on the frame after it arrives; it shows on the one after that.
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => {
				shown = true;
				ondrawn?.();
			});
		});
		return () => cancelAnimationFrame(frame);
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
				[SHORTCUTS.fit]: run(() => editor.fitWorld()),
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
		<MapCanvas {editor} {spaceHeld} embedded wheelZooms={engaged} />
	</div>
	<EditorToolbar {editor} only={LANDING_TOOLS} />
	<ToolOptions {editor} />
	<ZoomControls {editor} grid={false} />
	<LoadingBar since={editor.scene ? editor.waitingSince : undefined} label={UPDATING.label} done={UPDATING.done} readoutAt="bottom" />
	<LatitudeChoice {latitude} onchoose={(degrees) => editor.setSetting(LATITUDE_SETTING, degrees)} />
</div>
