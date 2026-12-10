<!--
	Choosing the avatar (PLAN D54): the one in use large, with the person's mark as others see it
	(D91), and beside it, centered on it, the others to choose from, small: the photo of each way
	the person signs in with that gives one, and their initials. Choosing a small one makes it the
	large one at once, and the one it replaces takes its place among the small. The ways of signing
	in are read after the page opens: until then the large one is the photo the account already
	shows. Last, its plus in red, where a photo of one's own will be added (DEFERRED).
-->
<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { initialsOf } from '../../account/initials';
	import type { Mark } from '../../account/marks';
	import { type AvatarPhoto, INITIALS } from '../../account/settings.svelte';
	import Avatar from './avatar.svelte';

	let {
		name,
		photos,
		chosen,
		photo,
		mark,
		busy = false,
		onchoose,
	}: {
		name: string;
		photos: readonly AvatarPhoto[];
		/** The way whose photo is shown, or `INITIALS`. */
		chosen: string;
		/** The photo the account shows now, known before `photos` are read. */
		photo?: string;
		mark?: Mark;
		busy?: boolean;
		onchoose: (source: string) => void;
	} = $props();

	const WAY_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub' };
	const photoLabel = (source: string) => `${WAY_NAMES[source] ?? source} photo`;
	const choices = $derived([
		...photos.map(({ source, url }) => ({ source, photo: url, label: photoLabel(source) })),
		// Named with the letters themselves, which the button shows.
		{ source: INITIALS, photo: undefined, label: `initials, ${initialsOf(name)}` },
	]);
	const shown = $derived(
		choices.find((choice) => choice.source === chosen) ??
			(photo ? { source: chosen, photo, label: photoLabel(chosen) } : choices.at(-1)),
	);
	const others = $derived(choices.filter((choice) => choice.source !== shown?.source));
</script>

<div class="flex flex-wrap items-center gap-4">
	<span class="relative flex size-12" role="img" aria-label="Your avatar, your {shown?.label}">
		<Avatar photo={shown?.photo} {name} {mark} size="md" tooltip={false} />
	</span>
	<ul class="flex items-center gap-2" aria-label="Other photos">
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
					<span class="flex" aria-hidden="true"><Avatar photo={choice.photo} {name} size="sm" tooltip={false} /></span>
				</button>
			</li>
		{/each}
		<li class="bg-surface-sunken border-border-strong text-danger-text flex size-8 items-center justify-center rounded-full border" title="A photo of your own, to come (DEFERRED)">
			<PlusIcon class="size-4" aria-hidden="true" />
			<span class="sr-only">A photo of your own, to come</span>
		</li>
	</ul>
</div>
