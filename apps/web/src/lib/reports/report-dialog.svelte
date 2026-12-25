<!--
	Reporting a world or a person (PLAN D86, D130): a reason and a note if wanted, and the report goes
	to staff to review. A copyright claim goes to support by email, so for it the dialog says where to
	write in place of the note.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { FLAG_NOTE_MAX_LENGTH } from '../account/limits';
	import Busy from '../components/busy.svelte';
	import { SUPPORT_HREF } from '../components/site/site';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { INLINE_LINK, RADIO } from '../styles/surfaces.js';
	import { ShownError } from '../worlds/cloud';
	import { EMAILED_REASON, type ReportTarget, reasonOf, reasonsOf, sendReport } from './reports';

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

	const emailed = $derived(target.kind === 'world' && kind === EMAILED_REASON);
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
				description: error instanceof ShownError ? error.message : TRY_AGAIN,
			});
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
		</Dialog.Header>
		<fieldset class="flex flex-col gap-3">
			<legend class="mb-2 text-sm font-medium">Reason</legend>
			{#each reasonsOf(target) as option (option)}
				{@const reason = reasonOf(target, option)}
				<div class="flex items-center gap-3">
					<input id="report-{option}" type="radio" name="report-reason" value={option} bind:group={kind} class={RADIO} />
					<label for="report-{option}" class="cursor-pointer text-sm">{reason?.label}</label>
				</div>
			{/each}
		</fieldset>
		{#if emailed}
			<p class="text-sm">
				If this world copies your work, write to <a class={INLINE_LINK} href={SUPPORT_HREF}>{SITE.support}</a>. The
				<a class={INLINE_LINK} href="/copyright">copyright policy</a> says what to include.
			</p>
			<Dialog.Footer><Button onclick={() => (open = false)}>Close</Button></Dialog.Footer>
		{:else}
			<form class="flex flex-col gap-4" onsubmit={report}>
				<div class="flex flex-col gap-1.5">
					<label for="report-note" class="text-sm font-medium">Details</label>
					<Textarea id="report-note" bind:value={note} maxlength={FLAG_NOTE_MAX_LENGTH} placeholder="Optional" />
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
					<Button type="submit" disabled={!kind || busy}>
						{#if busy}<Busy>Reporting</Busy>{:else}Report{/if}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
