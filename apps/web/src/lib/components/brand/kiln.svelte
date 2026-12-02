<!--
	The kiln of a brand mark, in its own units (`kiln-mark.svelte` draws it alone, the wordmark as
	its last letter): its brick, the flame, the flame's gold heart and the light inside the arch.
	The light and the heart come up while the link or button around the mark is pointed at or
	focused, and the flame answers the pointer (`flame.ts`). With `bricks`, the brick joints are
	drawn, as the brand asks of a mark large enough to show them (docs/brand), and the light
	shows through them too.
-->
<svelte:options namespace="svg" />

<script lang="ts">
	import { CORE_CLASS, FLAME_CLASS, flameDraft, GLOW_CLASS, JOINT_LIGHT_CLASS } from './flame.js';
	import { parseFlame } from './flame-motion.js';

	let { bricks = false }: { bricks?: boolean } = $props();

	const BODY = 'M0 102.65L31.06 102.65L31.06 57.47C31.06 50.47 33.85 43.75 38.8 38.8C43.75 33.85 50.47 31.06 57.47 31.06C64.47 31.06 71.19 33.85 76.14 38.8C81.09 43.75 83.87 50.47 83.87 57.47L83.87 102.65L114.94 102.65L114.94 57.47C114.94 42.23 108.88 27.61 98.11 16.83C87.33 6.05 72.71 0 57.47 0C42.23 0 27.61 6.05 16.83 16.83C6.05 27.61 0 42.23 0 57.47Z';
	const FLAME = 'M71.09 102.65C74.54 99.22 76.37 94.25 76.37 88.41C76.37 79.93 73.96 73.47 71.47 66.77C68.29 58.23 64.96 49.3 66.32 35.32C57.47 44.98 51.03 57.85 51.84 72.33C49.42 69.11 47.01 65.89 45.4 61.06C40.58 71.52 38.57 79.57 38.57 88.41C38.57 94.25 40.4 99.22 43.84 102.65L71.09 102.65Z';
	/** With its joints the kiln's flame is drawn 12% smaller (docs/brand). */
	const BODY_WITH_JOINTS = 'M0 102.65L31.06 102.65L31.06 63.27L0 63.27ZM83.87 102.65L114.94 102.65L114.94 63.27L83.87 63.27ZM34.53 44.39L9.33 26.08C3.24 35.42 0 46.32 0 57.47L31.06 57.47C31.06 52.88 32.26 48.37 34.53 44.39ZM83.87 57.47L114.94 57.47C114.94 46.32 111.7 35.42 105.61 26.08L80.41 44.39C82.68 48.37 83.87 52.88 83.87 57.47ZM62.82 31.61L72.45 1.99C62.64 -0.66 52.3 -0.66 42.49 1.99L52.12 31.61C55.65 30.88 59.29 30.88 62.82 31.61ZM77 39.7L102.2 21.39C95.82 13.48 87.46 7.4 77.96 3.78L68.34 33.4C71.62 34.89 74.57 37.03 77 39.7ZM46.6 33.4L36.97 3.78C27.48 7.4 19.12 13.48 12.74 21.39L37.94 39.7C40.37 37.03 43.31 34.89 46.6 33.4Z';
	const FLAME_WITH_JOINTS = 'M69.63 102.65C72.71 99.58 74.35 95.15 74.35 89.94C74.35 82.36 72.2 76.59 69.97 70.61C67.13 62.99 64.16 55.02 65.37 42.54C57.47 51.16 51.72 62.65 52.44 75.58C50.29 72.7 48.13 69.83 46.7 65.52C42.39 74.86 40.59 82.04 40.59 89.94C40.59 95.15 42.23 99.58 45.3 102.65L69.63 102.65Z';
	/** The opening between the piers, under the arch: where the light is. */
	const OPENING = 'M31.06 102.65L31.06 57.47A26.405 26.405 0 0 1 83.87 57.47L83.87 102.65Z';
	/**
	 * Where the light is brightest and how far it reaches, and its stops: how far out each lies,
	 * its color, and its share of the light's strength. It still glows at the top of the vault.
	 */
	const LIGHT = { x: 57.47, y: 88, radius: 60 };
	const LIGHT_STOPS = [
		{ offset: 0, color: '--brand-flame-core', share: 1 },
		{ offset: 0.3, color: '--brand-flame', share: 0.8 },
		{ offset: 0.6, color: '--brand-flame', share: 0.45 },
		{ offset: 0.85, color: '--brand-flame', share: 0.25 },
		{ offset: 1, color: '--brand-flame', share: 0.16 },
	];
	/** The light through the joints: drawn behind the brick, it shows only between the bricks. */
	const JOINT_LIGHT = { x: 57.47, y: 88, radius: 80 };
	const JOINT_STOPS = [
		{ offset: 0, color: '--brand-flame', share: 1 },
		{ offset: 1, color: '--brand-flame', share: 0.45 },
	];
	/** The heart is the flame drawn this much smaller, about the middle of its base. */
	const CORE_SCALE = 0.5;

	const flame = $derived(bricks ? FLAME_WITH_JOINTS : FLAME);
	const coreTransform = $derived.by(() => {
		const { centerX, baseY } = parseFlame(flame);
		return `matrix(${CORE_SCALE} 0 0 ${CORE_SCALE} ${centerX * (1 - CORE_SCALE)} ${baseY * (1 - CORE_SCALE)})`;
	});
	const uid = $props.id();
</script>

{#snippet light(id: string, at: typeof LIGHT, stops: typeof LIGHT_STOPS)}
	<radialGradient {id} gradientUnits="userSpaceOnUse" cx={at.x} cy={at.y} r={at.radius}>
		{#each stops as stop (stop.offset)}
			<stop
				offset={stop.offset}
				style:stop-color="var({stop.color})"
				style:stop-opacity="calc(var(--brand-glow-opacity) * {stop.share})"
			/>
		{/each}
	</radialGradient>
{/snippet}

<defs>
	{@render light(`kiln-light-${uid}`, LIGHT, LIGHT_STOPS)}
	{#if bricks}
		{@render light(`kiln-joints-${uid}`, JOINT_LIGHT, JOINT_STOPS)}
	{/if}
</defs>
{#if bricks}
	<path class={JOINT_LIGHT_CLASS} fill="url(#kiln-joints-{uid})" d={BODY} />
{/if}
<path fill="currentColor" d={bricks ? BODY_WITH_JOINTS : BODY} />
<path class={GLOW_CLASS} fill="url(#kiln-light-{uid})" d={OPENING} />
{#key flame}
	<g {@attach flameDraft}>
		<path class={FLAME_CLASS} d={flame} />
		<g transform={coreTransform}>
			<path class={CORE_CLASS} d={flame} />
		</g>
	</g>
{/key}
