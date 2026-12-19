<!--
	Reporting a world or a person (PLAN D86, D130): a reason, each saying what it covers, and a note
	if wanted, and the report goes to staff to review. A copyright claim is a legal notice, so for
	it the dialog widens to the copyright notice's whole form, the world's link already in it, in
	place of the note.
-->
<script lang="ts">
	import { FLAG_NOTE_MAX_LENGTH } from '../account/limits';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import NoticeForm from '../copyright/notice-form.svelte';
	import { notify } from '../notify';
	import { RADIO } from '../styles/surfaces.js';
	import { ShownError } from '../worlds/cloud';
	import { worldLink } from '../worlds/links';
	import { NOTICE_REASON, type ReportTarget, reasonOf, reasonsOf, sendReport } from './reports';

	let {
		open = $bindable(false),
		target,
		onreported,
		send = fetch,
	}: {
		open?: boolean;
		target: ReportTarget;
		/** The report was taken, for the reason named. */
		onreported?: (kind: string) => void;
		send?: typeof fetch;
	} = $props();

	let kind = $state<string | undefined>(undefined);
	let note = $state('');
	let busy = $state(false);

	const notice = $derived(target.kind === 'world' && kind === NOTICE_REASON);
	const title = $derived(target.kind === 'world' ? `Report “${target.name}”` : `Report ${target.name}`);

	$effect(() => {
		if (!open) return;
		kind = undefined;
		note = '';
	});

	async function report(event: SubmitEvent) {
		event.preventDefault();
		if (!kind || busy) return;
		busy = true;
		try {
			await sendReport(target, kind, note, send);
			onreported?.(kind);
			open = false;
			notify.success('Reported for review');
		} catch (error) {
			notify.error('Could not send the report', {
				description: error instanceof ShownError ? error.message : 'Try again.',
			});
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class={['max-h-[90vh] overflow-y-auto', notice ? 'sm:max-w-2xl' : 'sm:max-w-md']}>
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
			<Dialog.Description>MapKiln staff review every report. Nothing changes until they do.</Dialog.Description>
		</Dialog.Header>
		<fieldset class="flex flex-col gap-3">
			<legend class="mb-2 text-sm font-medium">Reason</legend>
			{#each reasonsOf(target) as option (option)}
				{@const reason = reasonOf(target, option)}
				<div class="flex items-start gap-3">
					<input
						id="report-{option}"
						type="radio"
						name="report-reason"
						value={option}
						bind:group={kind}
						aria-describedby="report-{option}-says"
						class="{RADIO} mt-0.5"
					/>
					<span class="flex flex-col">
						<label for="report-{option}" class="cursor-pointer text-sm font-medium">{reason?.label}</label>
						<span id="report-{option}-says" class="text-fg-muted text-xs">{reason?.says}</span>
					</span>
				</div>
			{/each}
		</fieldset>
		{#if notice && target.kind === 'world'}
			<div class="flex flex-col gap-4 border-t pt-5">
				<p class="text-sm">A copyright claim is a legal notice, and the law asks for each part of it below.</p>
				<NoticeForm {send} initial={{ world: worldLink(location.origin, target.id) }} />
			</div>
		{:else}
			<form class="flex flex-col gap-4" onsubmit={report}>
				<div class="flex flex-col gap-1.5">
					<label for="report-note" class="text-sm font-medium">Details</label>
					<Textarea id="report-note" bind:value={note} maxlength={FLAG_NOTE_MAX_LENGTH} placeholder="Optional" />
				</div>
				<Dialog.Footer>
					<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
					<Button type="submit" disabled={!kind || busy}>
						{#if busy}<Busy>Reporting</Busy>{:else}Report{/if}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
