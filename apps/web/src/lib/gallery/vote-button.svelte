<!--
	A listed world's upvote (PLAN D86): pressed to give it, pressed again to take it back, with the
	votes beside it. A vote given is drawn in the ember, the one accent, so one's own reads at a
	glance. Someone signed out is led to sign in; someone in the world cannot vote for it, and the
	tooltip says so.
-->
<script lang="ts">
	import ArrowBigUpIcon from '@lucide/svelte/icons/arrow-big-up';
	import { untrack } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import { galleryRefusal } from './refusals';

	let {
		worldName,
		votes: givenVotes,
		voted: givenVoted,
		member,
		signInHref,
		vote,
	}: {
		worldName: string;
		votes: number;
		voted: boolean;
		member: boolean;
		/** Where someone signed out signs in to vote; absent once signed in. */
		signInHref?: string;
		/** Gives the vote or takes it back; the world's votes after it. */
		vote: (up: boolean) => Promise<number>;
	} = $props();

	/** As the person left it, ahead of the server's word. */
	let votes = $state(untrack(() => givenVotes));
	let voted = $state(untrack(() => givenVoted));
	let busy = $state(false);

	/** A vote given: the arrow, the count and the outline in the accent, hovered or not. */
	const GIVEN = 'aria-pressed:border-primary/50 aria-pressed:text-primary aria-pressed:hover:text-primary';
	const MEMBER_REASON = 'You can’t vote for worlds you’re in';
	const SIGN_IN_REASON = 'Sign in to vote';
	const shownVotes = $derived(votes.toLocaleString('en-US'));

	async function press() {
		if (busy) return;
		const up = !voted;
		busy = true;
		voted = up;
		votes += up ? 1 : -1;
		try {
			votes = await vote(up);
		} catch (error) {
			voted = !up;
			votes += up ? -1 : 1;
			notify.error(up ? 'Could not vote' : 'Could not take the vote back', {
				description: galleryRefusal(error) ?? TRY_AGAIN,
			});
		} finally {
			busy = false;
		}
	}
</script>

<!-- The name is read from what the button shows, so the count it shows is part of its name (WCAG 2.5.3). -->
{#snippet face()}
	<ArrowBigUpIcon class={voted ? 'fill-current' : ''} aria-hidden="true" />
	<span class="sr-only">Vote for {worldName},</span>
	<span class="tabular-nums">{shownVotes}</span>
	<span class="sr-only">{votes === 1 ? 'vote' : 'votes'}</span>
{/snippet}

<span class="inline-flex shrink-0 items-center">
	{#if signInHref || member}
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					{#if signInHref}
						<Button {...props} href={signInHref} variant="outline" size="sm">{@render face()}</Button>
					{:else}
						<Button
							{...props}
							variant="outline"
							size="sm"
							aria-disabled="true"
							class={UNAVAILABLE}
						>
							{@render face()}
						</Button>
					{/if}
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content>{signInHref ? SIGN_IN_REASON : MEMBER_REASON}</Tooltip.Content>
		</Tooltip.Root>
	{:else}
		<Button variant="outline" size="sm" aria-pressed={voted} class={GIVEN} onclick={() => void press()}>
			{@render face()}
		</Button>
	{/if}
</span>
