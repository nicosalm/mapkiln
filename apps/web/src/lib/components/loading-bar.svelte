<!--
	What the app shows while something takes time (a world opening, the map catching up with a
	change): a bar across the top of what waits, and what is being waited for. When the wait is over,
	what it was for stays for a moment. A wait too short to follow shows nothing at all.
-->
<script lang="ts" module>
	/** A wait shorter than this shows nothing: a bar that only flickers says less than none. */
	export const SHOW_AFTER_MS = 150;
	/** What a wait was for stays on screen this long after it. */
	export const LINGER_MS = 2_500;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import { READOUT } from '../styles/surfaces.js';
	import Busy from './busy.svelte';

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
		/** The wait came to nothing (an error is shown in its place): say nothing once it ends. */
		quiet?: boolean;
		showAfterMs?: number;
		lingerMs?: number;
		/** Which corner on the left the readout stands in: the bottom, where the tools take the top (the landing page's editor). */
		readoutAt?: 'top' | 'bottom';
	} = $props();

	/** The wait has lasted long enough to be shown. */
	let waiting = $state(false);
	/** What the last wait was for, while that stays on screen. */
	let over = $state<string>();
	/** What will have happened once the wait that is on is over: by then `done` may be the next wait's. */
	let ending: string | undefined;

	$effect(() => {
		if (since === undefined) {
			if (untrack(() => waiting) && !untrack(() => quiet)) over = ending;
			waiting = false;
			return;
		}
		ending = done;
		over = undefined;
		const timer = setTimeout(() => (waiting = true), since + showAfterMs - performance.now());
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (over === undefined) return;
		const timer = setTimeout(() => (over = undefined), lingerMs);
		return () => clearTimeout(timer);
	});
</script>

{#if waiting || over}
	<div class="pointer-events-none absolute inset-0" data-slot="loading-bar">
		{#if waiting}
			<!-- A line across the top of what waits, where a bar that fills runs in a groove. -->
			<Progress value={null} aria-label={label} class="bg-border inset-shadow-none! h-0.5 rounded-none" />
		{/if}
		<p
			class={[READOUT, 'absolute left-3 px-2 py-1 text-xs whitespace-nowrap', readoutAt === 'top' ? 'top-3' : 'bottom-3']}
			aria-hidden="true"
			data-slot="loading-readout"
		>
			{#if waiting}<Busy>{label}</Busy>{:else}{over}{/if}
		</p>
	</div>
{/if}
<!-- Said once when a wait shows and once when it is over. -->
<p class="sr-only" aria-live="polite">{waiting ? `${label}...` : over}</p>
