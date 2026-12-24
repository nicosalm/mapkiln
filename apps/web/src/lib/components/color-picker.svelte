<!--
	Any color: a field of its saturation and brightness over a slider for its hue. The caller shows the
	color's code, if it is to be typed.
-->
<script lang="ts">
	import { FLAT_FOCUS } from '../styles/surfaces.js';
	import { type Hsv, hexOfHsv, hsvOfHex } from '../theme/hsv';
	import { Slider } from './ui/slider/index.js';

	let { value, onchange, label }: { value: string; onchange: (hex: `#${string}`) => void; label: string } = $props();

	const TURN_DEG = 360;
	const HUE_MOST = TURN_DEG - 1;
	const STEP = 0.02;
	const LEAP = 0.1;
	const MOVES: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
	const HUE_STOPS_DEG = [0, 60, 120, 180, 240, 300, HUE_MOST];
	const pure = (h: number) => hexOfHsv({ h, s: 1, v: 1 });
	const [BLACK, WHITE] = [0, 1].map((v) => hexOfHsv({ h: 0, s: 0, v }));
	const EVERY_HUE = `linear-gradient(to right, ${HUE_STOPS_DEG.map(pure).join(', ')})`;

	/** Kept beside the color itself: a gray has no hue of its own, and black no saturation. */
	let kept = $state<Hsv>({ h: 0, s: 0, v: 0 });
	const hsv = $derived.by(() => {
		if (hexOfHsv(kept) === value) return kept;
		const own = hsvOfHex(value);
		return own.s === 0 ? { ...own, h: kept.h } : own;
	});
	let field = $state<HTMLElement>();

	const clamp = (share: number) => Math.min(1, Math.max(0, share));
	const percent = (share: number) => `${Math.round(share * 100)}%`;

	function set(next: Partial<Hsv>): void {
		kept = { ...hsv, ...next };
		onchange(hexOfHsv(kept));
	}

	function point(event: PointerEvent): void {
		if (!field || (event.type === 'pointermove' && !field.hasPointerCapture(event.pointerId))) return;
		if (event.type === 'pointerdown') field.setPointerCapture(event.pointerId);
		const { left, top, width, height } = field.getBoundingClientRect();
		set({ s: clamp((event.clientX - left) / width), v: 1 - clamp((event.clientY - top) / height) });
	}

	function onkeydown(event: KeyboardEvent): void {
		const move = MOVES[event.key];
		if (!move) return;
		event.preventDefault();
		const by = event.shiftKey ? LEAP : STEP;
		set({ s: clamp(hsv.s + move[0] * by), v: clamp(hsv.v + move[1] * by) });
	}
</script>

<fieldset aria-label={label} class="flex w-full flex-col gap-4" data-slot="color-picker">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		bind:this={field}
		role="slider"
		tabindex="0"
		aria-label="Saturation and brightness"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(hsv.s * 100)}
		aria-valuetext={`Saturation ${percent(hsv.s)}, brightness ${percent(hsv.v)}`}
		class="border-border-strong relative h-36 w-full cursor-crosshair touch-none rounded-lg border outline-none {FLAT_FOCUS}"
		style:background={`linear-gradient(to top, ${BLACK}, transparent), linear-gradient(to right, ${WHITE}, ${pure(hsv.h)})`}
		onpointerdown={point}
		onpointermove={point}
		{onkeydown}
	>
		<span
			class="border-swatch-mark ring-swatch-mark-edge pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ring-1"
			style:left={percent(hsv.s)}
			style:top={percent(1 - hsv.v)}
			style:background-color={value}
		></span>
	</div>
	<Slider type="single" min={0} max={HUE_MOST} step={1} thumbLabel="Hue" groove={EVERY_HUE} bind:value={() => Math.round(hsv.h) % TURN_DEG, (h) => set({ h })} />
</fieldset>
