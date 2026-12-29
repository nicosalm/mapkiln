<!--
	A world's versions (DATA_MODEL §8), as a part of the History panel (PLAN D151): the versions
	kept of it, newest first, one before each person's first edit of a day, named for them, and
	those saved by name, with who saved each. A version chosen can be restored, which writes it over the world as a change that can be
	undone, once the world as it stands is kept as a version too. For those who may edit a cloud
	world. Who saved a version is shown by their avatar, with its mark (D91), and named for
	assistive technology.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { UNNAMED_USER } from '../account/initials';
	import { VERSIONS_PER_WORLD_PER_DAY, WORLD_NAME_MAX_LENGTH } from '../account/limits';
	import { MARK_LABELS } from '../account/marks';
	import Avatar from '../components/account/avatar.svelte';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import { Input } from '../components/ui/input/index.js';
	import { tellFailure } from '../errors/failures-told';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { GROUP_HEADING } from '../styles/type.js';
	import type { Supabase } from '../supabase/types';
	import { versionTime } from '../worlds/version-time';
	import { keepVersion, listVersions, restoreWorldVersion, VersionError, type WorldVersion } from '../worlds/versions';
	import type { WorldMarks } from '../worlds/world-marks.svelte';
	import type { OpenWorld } from '../worlds/worlds';

	let {
		world,
		client,
		marks,
		selfId,
		keptDays = null,
	}: {
		world: OpenWorld;
		client: Supabase;
		marks?: WorldMarks;
		/** The person's own account: a version kept before their own edits says so. */
		selfId?: string;
		/** How many days the world's plan keeps versions; none where it keeps them all. */
		keptDays?: number | null;
	} = $props();

	/** The world as it stands, chosen until a version is: there is nothing to restore then. */
	const CURRENT = 'current';
	const KIND_LABELS = { daily: 'Daily', restore: 'Before a restore', migration: 'Before an update' } as const;
	const ROW =
		'focus-visible:ring-focus-ring/50 flex w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none focus-visible:ring-3';

	let versions = $state.raw<WorldVersion[]>();
	let failed = $state(false);
	let chosen = $state(CURRENT);
	let naming = $state(false);
	let name = $state('');
	/** What is under way: a version being saved or one being restored, one at a time. */
	let working = $state<'saving' | 'restoring'>();
	const busy = $derived(working !== undefined);
	let nameField = $state<HTMLInputElement | null>(null);
	let now = $state(Date.now());

	/** A daily version is kept before a member's first edit of the day, and is named for them where the room said who. */
	function labelOf(version: WorldVersion): string {
		if (version.kind === 'named') return version.name ?? '';
		if (version.kind !== 'daily' || !version.by) return KIND_LABELS[version.kind];
		if (version.by.id === selfId) return 'Before your edits';
		return `Before ${version.by.name ?? UNNAMED_USER}’s edits`;
	}

	async function load(): Promise<void> {
		try {
			versions = await listVersions(client, world.summary.id);
			now = Date.now();
			failed = false;
		} catch {
			failed = true;
		}
	}

	$effect(() => {
		void load();
	});
	$effect(() => {
		void marks?.meet(versions?.flatMap((version) => (version.by ? [version.by.id] : [])) ?? []);
	});

	async function startNaming(): Promise<void> {
		naming = true;
		await tick();
		nameField?.focus();
	}

	function stopNaming(): void {
		naming = false;
		name = '';
	}

	const DAILY_LIMIT = 'Daily version limit reached';
	const DAILY_LIMIT_WHY = `Each world can save ${VERSIONS_PER_WORLD_PER_DAY} versions a day.`;
	const NOTHING_CHANGED = 'Nothing was changed.';
	const atLimit = (error: unknown) => error instanceof VersionError && error.reason === 'limit';

	async function save(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const trimmed = name.trim();
		if (!trimmed || busy) return;
		working = 'saving';
		try {
			await keepVersion(world.summary.id, world.doc, 'named', trimmed);
			notify.success('Version saved');
			stopNaming();
			await load();
		} catch (error) {
			if (atLimit(error)) notify.error(DAILY_LIMIT, { description: `${DAILY_LIMIT_WHY} Try again later.` });
			else notify.error('Could not save the version', { description: TRY_AGAIN });
		} finally {
			working = undefined;
		}
	}

	async function restore(): Promise<void> {
		if (chosen === CURRENT || busy) return;
		working = 'restoring';
		try {
			const changed = await restoreWorldVersion(world, chosen);
			if (changed) notify.success('Version restored');
			else notify.info('Already at this version');
			chosen = CURRENT;
			await load();
		} catch (error) {
			if (atLimit(error)) {
				notify.error(DAILY_LIMIT, {
					description: `${DAILY_LIMIT_WHY} Restoring saves a version first, so it counts toward the limit. ${NOTHING_CHANGED}`,
				});
				return;
			}
			console.error('Restoring the version failed', error);
			tellFailure(error, 'restoring a version');
			notify.error('Could not restore the version', { description: `${NOTHING_CHANGED} ${TRY_AGAIN}` });
		} finally {
			working = undefined;
		}
	}
</script>

<section aria-labelledby="versions" class="flex flex-col gap-3">
	<div class="flex flex-col gap-1">
		<h3 id="versions" class={GROUP_HEADING}>Versions</h3>
		<p class="text-fg-muted text-xs">A version is saved each day before each person’s first edit.</p>
		{#if keptDays !== null}<p class="text-fg-muted text-xs">Versions are kept for {keptDays} days.</p>{/if}
	</div>
		{#if naming}
			<form class="flex flex-col gap-2" onsubmit={save}>
				<Input
					bind:ref={nameField}
					bind:value={name}
					aria-label="Version name"
					placeholder="Version name"
					required
					maxlength={WORLD_NAME_MAX_LENGTH}
					onkeydown={(event) => {
						if (event.key === 'Escape') {
							event.stopPropagation();
							stopNaming();
						}
					}}
				/>
				<div class="flex justify-end gap-2">
					<Button type="button" variant="ghost" onclick={stopNaming}>Cancel</Button>
					<Button type="submit" disabled={busy}>
						{#if working === 'saving'}<Busy>Saving</Busy>{:else}Save{/if}
					</Button>
				</div>
			</form>
		{:else}
			<Button variant="outline" onclick={startNaming}>Save version as...</Button>
		{/if}
			{#if failed}
				<div class="flex flex-col items-start gap-2">
					<p class="text-fg-muted text-sm">The versions could not be loaded.</p>
					<Button variant="outline" size="sm" onclick={load}>Try again</Button>
				</div>
			{:else if !versions}
				<p class="text-fg-muted text-sm"><Busy>Loading</Busy></p>
			{:else}
				<ul class="-mx-2 flex flex-col" aria-label="Versions">
					{#each [undefined, ...versions] as version (version?.id ?? CURRENT)}
						{@const id = version?.id ?? CURRENT}
						<li>
							<button
								type="button"
								class={[ROW, chosen === id ? 'bg-muted' : 'hover:bg-muted/60']}
								aria-pressed={chosen === id}
								onclick={() => (chosen = id)}
							>
								<span class="flex min-w-0 flex-1 flex-col">
									<span class="truncate text-sm font-medium">{version ? labelOf(version) : 'Current'}</span>
									<span class="text-fg-muted text-xs">{version ? versionTime(version.createdAtMs, now) : 'Now'}</span>
								</span>
								{#if version?.by}
									{@const mark = marks?.of(version.by.id)}
									<span class="flex" aria-hidden="true">
										<Avatar id={version.by.id} photo={version.by.photo} {mark} tooltip={false} />
									</span>
									<!-- A daily version's own label says whose edits it was kept before. -->
									{#if version.kind !== 'daily'}
										<span class="sr-only">Saved by {version.by.name ?? UNNAMED_USER}{mark ? `, ${MARK_LABELS[mark]}` : ''}</span>
									{/if}
								{/if}
							</button>
						</li>
					{/each}
				</ul>
				{#if versions.length === 0}
					<p class="text-fg-muted text-sm">No versions yet.</p>
				{/if}
			{/if}
	{#if chosen !== CURRENT}
		<div class="flex flex-col gap-2 border-t pt-3">
			<Button onclick={restore} disabled={busy}>
				{#if working === 'restoring'}<Busy>Restoring</Busy>{:else}Restore this version{/if}
			</Button>
			<p class="text-fg-muted text-xs">Restoring adds it as a new change, so you can undo it.</p>
		</div>
	{/if}
</section>
