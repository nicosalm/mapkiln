<!--
	Choosing the avatar (PLAN D54): the one in use large, and beside it, centered on it, the
	others to choose from, small: the photo of each way the person signs in with that gives one,
	and their initials. Choosing a small one makes it the large one, and the one it replaces takes
	its place among the small. Last, its plus in red, where a photo of one's own will be added (DEFERRED).
-->
<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { fade } from 'svelte/transition';
	import { initialsOf } from '../../account/initials';
	import { type AvatarPhoto, INITIALS } from '../../account/settings.svelte';
	import { durationMs } from '../../styles/motion';
	import Avatar from './avatar.svelte';

	let {
		name,
		photos,
		chosen,
		busy = false,
		onchoose,
	}: {
		name: string;
		photos: readonly AvatarPhoto[];
		/** The way whose photo is shown, or `INITIALS`. */
		chosen: string;
		busy?: boolean;
		onchoose: (source: string) => void;
	} = $props();

	const WAY_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub' };
	const choices = $derived([
		...photos.map((photo) => ({ source: photo.source, photo: photo.url, label: `${WAY_NAMES[photo.source] ?? photo.source} photo` })),
		// Named with the letters themselves, which the button shows.
		{ source: INITIALS, photo: undefined, label: `initials, ${initialsOf(name)}` },
	]);
	const shown = $derived(choices.find((choice) => choice.source === chosen) ?? choices.at(-1));
	const others = $derived(choices.filter((choice) => choice !== shown));

	/** The large avatar fades in as it changes. */
	const swapMs = durationMs('--duration-base');
</script>

<div class="flex flex-wrap items-center gap-4">
	<span class="relative flex size-24" role="img" aria-label="Your avatar, your {shown?.label}">
		{#key shown?.source}
			<span class="absolute inset-0 flex" in:fade={{ duration: swapMs }}>
				<Avatar photo={shown?.photo} {name} size="lg" tooltip={false} />
			</span>
		{/key}
	</span>
	<ul class="flex items-center gap-3" aria-label="Other photos">
		{#each others as choice (choice.source)}
			<li>
				<button
					type="button"
					class="focus-visible:ring-focus-ring/50 flex rounded-full outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50"
					aria-label="Use your {choice.label}"
					title="Use your {choice.label}"
					disabled={busy}
					onclick={() => onchoose(choice.source)}
				>
					<span class="flex" aria-hidden="true"><Avatar photo={choice.photo} {name} size="md" tooltip={false} /></span>
				</button>
			</li>
		{/each}
		<li class="bg-surface-sunken border-border-strong text-danger-text flex size-12 items-center justify-center rounded-full border" title="A photo of your own, to come (DEFERRED)">
			<PlusIcon class="size-5" aria-hidden="true" />
			<span class="sr-only">A photo of your own, to come</span>
		</li>
	</ul>
</div>
