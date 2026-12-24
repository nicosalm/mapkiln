<!--
	What an export will look like. The export itself draws it, only smaller, so the picture and the
	file agree. While the next picture is drawn the one before stays.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import Busy from '../components/busy.svelte';
	import { type ExportRequest, exportImage } from './export';

	let { request }: { request: ExportRequest } = $props();

	/** About twice as long as it is shown, for a sharp display. */
	const LONG_SIDE_PX = 1024;

	let picture = $state<string>();
	let failed = $state(false);

	/** The picture as an address, once the browser can show it without a blank moment. */
	async function drawn(signal: AbortSignal): Promise<string> {
		const image = await exportImage({ ...request, longSidePx: LONG_SIDE_PX }, () => {}, signal);
		const address = URL.createObjectURL(image);
		const ready = new Image();
		ready.src = address;
		await ready.decode();
		return address;
	}

	function show(next: string | undefined): void {
		if (picture) URL.revokeObjectURL(picture);
		picture = next;
	}

	$effect(() => {
		const drawing = new AbortController();
		const { signal } = drawing;
		drawn(signal).then(
			(address) => {
				if (signal.aborted) {
					URL.revokeObjectURL(address);
					return;
				}
				show(address);
				failed = false;
			},
			(error: unknown) => {
				if (signal.aborted) return;
				console.error('Drawing the export preview failed', error);
				show(undefined);
				failed = true;
			},
		);
		return () => drawing.abort();
	});

	onDestroy(() => show(undefined));
</script>

<div
	class="bg-surface-sunken text-fg-muted flex h-64 items-center justify-center overflow-hidden rounded-md border p-2 text-sm"
	data-slot="export-preview"
>
	{#if picture}
		<img src={picture} alt="Preview of the export" class="ring-border-strong max-h-full max-w-full rounded-xs ring-1" draggable="false" />
	{:else if failed}
		Could not draw the preview.
	{:else}
		<Busy>Drawing the preview</Busy>
	{/if}
</div>
