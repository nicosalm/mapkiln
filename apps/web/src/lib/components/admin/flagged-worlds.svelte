<!--
	The gallery's flags and the copyright notices waiting for review in the admin area (PLAN D86,
	D92), by world, the one flagged last first: its newest flags, each with its reason and note, and
	each notice whole. A world is opened to read, what waits on it dismissed, or it is taken down,
	for a breach of the terms or, where a notice asks it, for copyright, each with the reason, which
	the audit log keeps.
-->
<script lang="ts">
	import { STRIKES_TO_CLOSE } from '../../account/limits';
	import { OPEN_TO_READ_SAYS, WORLD_FORM } from '../../admin/forms';
	import { FLAG_LABELS } from '../../gallery/flags';
	import type { FlaggedWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly FlaggedWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const VISIBILITY = { private: 'Private', link: 'Anyone with the link', listed: 'In the gallery' } as const;
	const UNNAMED = 'Unnamed owner';
	const DETAILS = 'text-fg-muted grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No flags are waiting for review.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Flagged worlds">
		{#each worlds as world (world.id)}
			{@const more = world.flagCount - world.flags.length}
			{@const noticed = world.flags.some((flag) => flag.notice)}
			<li class="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-xs">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						<span>{VISIBILITY[world.visibility]}</span>
						<span>{world.flagCount === 1 ? '1 flag' : `${world.flagCount.toLocaleString('en-US')} flags`}</span>
					</span>
				</div>
				<ul class="flex flex-col gap-3" aria-label="Flags on {world.name}">
					{#each world.flags as flag (flag.id)}
						<li class="flex flex-col gap-1 text-sm">
							<span class="flex flex-wrap items-baseline gap-x-3">
								<span class="font-medium">{flag.notice ? 'Copyright notice' : FLAG_LABELS[flag.kind]}</span>
								<span class="text-fg-muted text-xs">{DATE.format(new Date(flag.createdAt))}</span>
							</span>
							{#if flag.note}<p class="text-fg-muted break-words">{flag.note}</p>{/if}
							{#if flag.notice}
								{@const reach = [flag.notice.email, flag.notice.phone, flag.notice.address].filter(Boolean)}
								<dl class={DETAILS}>
									<dt>From</dt>
									<dd class="whitespace-pre-line">{flag.notice.name}, {reach.join(', ')}</dd>
									<dt>Copyrighted work</dt>
									<dd class="whitespace-pre-line">{flag.notice.work}</dd>
									<dt>Infringing material</dt>
									<dd class="whitespace-pre-line">{flag.notice.infringing}</dd>
									<dt>Signed</dt>
									<dd>{flag.notice.signature}</dd>
								</dl>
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
							label="Take down"
							title="Take down “{world.name}”"
							says="The world becomes private: it leaves the gallery, its link stops working and its owner is emailed the reason."
							action="?/takeDown"
							fields={{ [WORLD_FORM.world]: world.id }}
							destructive
						/>
						{#if noticed}
							<ReasonAction
								label="Take down for copyright"
								title="Take down “{world.name}” for copyright"
								says="The world becomes private and its owner is emailed the reason, which should say what the notice claims. It is a strike against the owner, and strike {STRIKES_TO_CLOSE} closes their account."
								action="?/takeDownForCopyright"
								fields={{ [WORLD_FORM.world]: world.id }}
								destructive
							/>
						{/if}
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}
