<!--
	Where a public world's card is drawn (PLAN D101), for Browser Run alone. It opens the world
	with the token its address carries, derives the map, draws its picture in both schemes as a
	card on the worlds page is drawn, and keeps it through the app with the same token, with the
	names on the map for the server's word check (D130). It says how that went in `data-card`, for
	the browser driving it to read.
-->
<script lang="ts">
	import { readWorld } from '@map/doc';
	import { onMount } from 'svelte';
	import { deriveInput, mapState } from '#lib/editor/derive-input.js';
	import { workerEngine } from '#lib/editor/engine-client.js';
	import { keepCard } from '#lib/worlds/cards.js';
	import { viewTokenOf } from '#lib/worlds/links.js';
	import { drawPreview, previewImage } from '#lib/worlds/preview.js';
	import { openWorld } from '#lib/worlds/worlds.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let card = $state<'drawing' | 'kept' | 'failed'>('drawing');

	async function draw(worldId: string, token: string): Promise<void> {
		const world = await openWorld(worldId, token);
		const engine = workerEngine();
		try {
			const state = readWorld(world.doc);
			const input = deriveInput(mapState(world.meta, state, world.summary.name));
			const { scene } = await engine.derive(worldId, input, false);
			const pixels = await drawPreview(scene, input.style, async () => true);
			if (!pixels) throw new Error('The picture was not drawn');
			const names = [world.summary.name, world.meta.subtitle ?? '', ...state.entities.map(({ name }) => name)];
			await keepCard(
				worldId,
				token,
				{ light: await previewImage(pixels.light), dark: await previewImage(pixels.dark) },
				names.filter((name) => name !== ''),
			);
		} finally {
			await engine.close(worldId);
			await world.close();
		}
	}

	onMount(() => {
		const token = viewTokenOf(location.hash);
		if (!token) {
			card = 'failed';
			return;
		}
		draw(data.worldId, token).then(
			() => {
				card = 'kept';
			},
			(error: unknown) => {
				console.error('The card was not drawn', error);
				card = 'failed';
			},
		);
	});
</script>

<main data-card={card}></main>
