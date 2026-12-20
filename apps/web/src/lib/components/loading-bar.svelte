<!--
	What the app shows while something takes time (a world opening, the map catching up with a
	change): a bar across the top of what waits, what is being waited for, and how long it has
	taken so far, to the hundredth of a second. When the wait is over, how long it took stays
	for a moment. A wait too short to follow shows nothing at all.
-->
<script lang="ts" module>
	/** A wait shorter than this shows nothing: a bar that only flickers says less than none. */
	export const SHOW_AFTER_MS = 150;
	/** How long a wait took stays on screen this long after it. */
	export const LINGER_MS = 2_500;
	const MS_PER_SECOND = 1_000;
	const DECIMALS = 2;

	/** A time as the counter shows it: seconds, to the hundredth. */
	export function seconds(ms: number): string {
		return `${(Math.max(0, ms) / MS_PER_SECOND).toFixed(DECIMALS)} s`;
	}
</script>

<script lang="ts">
	import { Progress } from '#lib/components/ui/progress/index.js';
	import { READOUT } from '../styles/surfaces.js';

	let {
		since,
		label,
		done,
		quiet = false,
		showAfterMs = SHOW_AFTER_MS,
		lingerMs = LINGER_MS,
		readoutAt = 'top',
	}: {
		/** When the wait began, by the page's clock (`performance.now()`); nothing while nothing is waited for. */
		since: number | undefined;
		/** What is being waited for: "Updating the map". */
		label: string;
		/** What has happened once it is over: "Map updated". */
		done: string;
		/** The wait came to nothing (an error is shown in its place): say nothing of how long it took. */
		quiet?: boolean;
		showAfterMs?: number;
		lingerMs?: number;
		/** Which corner on the left the readout stands in: the bottom, where the tools take the top (the landing page's editor). */
		readoutAt?: 'top' | 'bottom';
	} = $props();

	/** The page's clock as of the latest frame, while a wait is on. */
	let now = $state(0);
	/** The wait that is over, and how long it took, while that stays on screen. */
	let over = $state.raw<{ done: string; ms: number }>();
	/** The wait as it was last seen on: what has ended when `since` goes. */
	let last: { since: number; done: string } | undefined;
	let lingering: ReturnType<typeof setTimeout> | undefined;

	const elapsedMs = $derived(since === undefined ? 0 : now - since);
	const waiting = $derived(since !== undefined && elapsedMs >= showAfterMs);
	const shown = $derived(waiting ? seconds(elapsedMs) : over ? seconds(over.ms) : undefined);

	$effect(() => {
		if (since === undefined) return;
		now = performance.now();
		let frame = requestAnimationFrame(function tick(time) {
			now = time;
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	});

	$effect(() => {
		if (since !== undefined) {
			last = { since, done };
			over = undefined;
			clearTimeout(lingering);
			return;
		}
		const ended = last;
		last = undefined;
		if (!ended || quiet) return;
		// A wait is over with the frame that shows what was waited for.
		const frame = requestAnimationFrame((time) => {
			const ms = time - ended.since;
			if (ms < showAfterMs) return;
			over = { done: ended.done, ms };
			lingering = setTimeout(() => {
				over = undefined;
			}, lingerMs);
		});
		return () => cancelAnimationFrame(frame);
	});

	$effect(() => () => clearTimeout(lingering));
</script>

{#if shown}
	<div class="pointer-events-none absolute inset-x-0 top-0" data-slot="loading-bar" data-waiting={waiting}>
		{#if waiting}
			<!-- A line across the top of what waits, where a bar that fills runs in a groove. -->
			<Progress value={null} aria-label={label} class="bg-border inset-shadow-none! h-0.5 rounded-none" />
		{/if}
		<p
			class={[READOUT, 'absolute left-3 px-2 py-1 text-xs whitespace-nowrap', readoutAt === 'top' ? 'top-3' : 'bottom-3']}
			aria-hidden="true"
			data-slot="loading-readout"
		>
			{waiting ? label : `${over?.done} in`}
			<span class="font-mono tabular-nums" data-slot="loading-time">{shown}</span>
		</p>
	</div>
{/if}
<!-- Said once when a wait shows and once when it is over: the counter itself would never stop talking. -->
<p class="sr-only" aria-live="polite">
	{waiting ? `${label}...` : over ? `${over.done} in ${seconds(over.ms)}` : ''}
</p>
