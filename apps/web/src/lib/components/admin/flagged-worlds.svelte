<!--
	The gallery's flags and the copyright notices waiting for review in the admin area (PLAN D86,
	D92), by world, the one flagged last first: its newest flags, each with its reason and note, and
	each notice whole. A world is opened to read, what waits on it dismissed, or it is taken down,
	for a breach of the terms or, from the notice that asks it, for copyright, each with the reason,
	which the audit log keeps. A takedown for copyright is made from its notice, so the owner's
	counter-notice goes on to that notice's sender alone.
-->
<script lang="ts">
	import { STRIKES_TO_CLOSE } from '../../account/limits';
	import { OPEN_TO_READ_SAYS, WORLD_FORM } from '../../admin/forms';
	import { FLAG_LABELS } from '../../gallery/flags';
	import type { FlaggedWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly FlaggedWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	/** How a world is shared, as the sentence under its name says it. */
	const VISIBILITY = { private: 'private', link: 'shared by link', listed: 'listed in the gallery' } as const;
	const UNNAMED = 'Unnamed owner';
	/** A notice's parts, named on the left and given on the right, beneath its heading. */
	const DETAILS = 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:text-fg-muted';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No flags are waiting for review.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Flagged worlds">
		{#each worlds as world (world.id)}
			{@const more = world.flagCount - world.flags.length}
			{@const noticed = world.flags.some((flag) => flag.notice)}
			<li class="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
				<div class="flex flex-col gap-0.5">
					<span class="font-medium">{world.name}</span>
					<p class="text-fg-muted text-xs break-words">
						Owned by <a href="/admin/accounts/{world.ownerId}" class="text-fg underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						and {VISIBILITY[world.visibility]}, with {world.flagCount === 1 ? '1 flag' : `${world.flagCount.toLocaleString('en-US')} flags`}.
					</p>
				</div>
				<ul class="flex flex-col gap-3" aria-label="Flags on {world.name}">
					{#each world.flags as flag (flag.id)}
						<li class="text-sm">
							<dl class={DETAILS}>
								<dt>Reason</dt>
								<dd>{flag.notice ? 'Copyright notice' : FLAG_LABELS[flag.kind]}</dd>
								<dt>Sent</dt>
								<dd>{DATE.format(new Date(flag.createdAt))}</dd>
								{#if flag.note}
									<dt>Note</dt>
									<dd class="break-words">{flag.note}</dd>
								{/if}
								{#if flag.notice}
									<dt>Claimant</dt>
									<dd>{flag.notice.name}</dd>
									<dt>Claimant’s email</dt>
									<dd class="break-all">{flag.notice.email}</dd>
									{#if flag.notice.phone}
										<dt>Claimant’s phone</dt>
										<dd>{flag.notice.phone}</dd>
									{/if}
									{#if flag.notice.address}
										<dt>Claimant’s postal address</dt>
										<dd class="whitespace-pre-line">{flag.notice.address}</dd>
									{/if}
									<dt>Copyrighted work</dt>
									<dd class="whitespace-pre-line">{flag.notice.work}</dd>
									<dt>Infringing material</dt>
									<dd class="whitespace-pre-line">{flag.notice.infringing}</dd>
									<dt>Signed</dt>
									<dd>{flag.notice.signature}</dd>
								{/if}
							</dl>
							{#if flag.notice && !world.takenDown}
								<div class="mt-2">
									<ReasonAction
										label="Take down for copyright"
										title="Take down “{world.name}” for {flag.notice.name}’s notice"
										says="The world becomes private and its owner is emailed the reason, which should say what the notice claims. It counts as a strike against the owner, and {STRIKES_TO_CLOSE} strikes close their account. If the owner sends a counter-notice, it goes only to this notice’s sender."
										action="?/takeDownForCopyright"
										fields={{ [WORLD_FORM.world]: world.id, [WORLD_FORM.notice]: flag.id }}
										destructive
									/>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
				{#if more > 0}
					<p class="text-fg-muted text-xs">{more === 1 ? 'One older flag is not shown.' : `${more.toLocaleString('en-US')} older flags are not shown.`}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<ReasonAction label="Open read-only" title="Open “{world.name}” read-only" says={OPEN_TO_READ_SAYS} action="?/view" fields={{ [WORLD_FORM.world]: world.id }} />
					<ReasonAction
						label="Dismiss flags"
						title="Dismiss the flags on “{world.name}”"
						says={noticed ? 'Its flags and notices are closed, and the world stays as it is.' : 'The flags are closed and the world stays as it is.'}
						action="?/dismiss"
						fields={{ [WORLD_FORM.world]: world.id }}
					/>
					<!-- A world already taken down is not taken down again: what waits on it is dismissed. -->
					{#if !world.takenDown}
						<ReasonAction
							label="Take down for the terms"
							title="Take down “{world.name}” for breaking the terms"
							says="The world becomes private. It leaves the gallery, its link stops working and its owner is emailed the reason."
							action="?/takeDown"
							fields={{ [WORLD_FORM.world]: world.id }}
							destructive
						/>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}
