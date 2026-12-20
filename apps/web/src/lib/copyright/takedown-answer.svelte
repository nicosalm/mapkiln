<!--
	One world taken down for copyright, as its owner meets it (PLAN D92): what was taken down, when
	and why, and a counter-notice to sign for it. Once answered it says so, and what follows.
-->
<script lang="ts">
	import { COUNTER_NOTICE_WAIT } from '../account/limits';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import { couldNot } from '../failures';
	import type { Supabase } from '../supabase/types';
	import NoticeFields, { type NoticeField } from './notice-fields.svelte';
	import { type CopyrightTakedown, CounterNoticeSchema, fileCounterNotice } from './notices';

	let {
		client,
		takedown,
		onanswered,
	}: { client: Supabase; takedown: CopyrightTakedown; onanswered: () => void | Promise<void> } = $props();

	const FIELDS: NoticeField[] = [
		{ key: 'name', label: 'Your name', autocomplete: 'name' },
		{ key: 'address', label: 'Postal address', long: true, autocomplete: 'street-address' },
		{ key: 'phone', label: 'Telephone number', type: 'tel', autocomplete: 'tel' },
	];
	const SIGNATURE: NoticeField[] = [{ key: 'signature', label: 'Signature: your full name' }];
	const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });
	const INVALID = 'Fill in every field.';
	const FAILED = couldNot('send the counter-notice');

	let values = $state<Record<string, string>>({});
	let busy = $state(false);
	let message = $state<string | undefined>(undefined);
	const prefix = $derived(`counter-${takedown.worldId}`);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const counter = CounterNoticeSchema.safeParse(values);
		if (!counter.success) {
			message = INVALID;
			return;
		}
		busy = true;
		message = undefined;
		try {
			await fileCounterNotice(client, takedown.worldId, counter.data);
			await onanswered();
		} catch {
			message = FAILED;
		} finally {
			busy = false;
		}
	}
</script>

<section aria-label="Takedown of {takedown.worldName}" class="flex flex-col gap-4 border-t pt-6 text-base">
	<p>
		<strong>{takedown.worldName}</strong> was taken down on {DAY.format(takedown.takenAtMs)}. {takedown.reason}
	</p>
	{#if takedown.counteredAtMs !== undefined}
		<p role="status">
			You answered on {DAY.format(takedown.counteredAtMs)}. MapKiln sends your counter-notice to the person who sent the
			notice, and lifts the takedown {COUNTER_NOTICE_WAIT.leastBusinessDays} to {COUNTER_NOTICE_WAIT.mostBusinessDays}
			business days later unless that person asks a court to stop the infringement.
		</p>
	{:else}
		<form class="flex max-w-xl flex-col gap-5" aria-label="Counter-notice for {takedown.worldName}" onsubmit={submit}>
			<NoticeFields fields={FIELDS} bind:values {prefix} disabled={busy} />
			<div class="flex flex-col gap-2">
				<p>Typing your name below signs this counter-notice. By signing it you state that:</p>
				<ul>
					<li>
						under penalty of perjury, you believe in good faith that the world was taken down by mistake or because it was
						misidentified;
					</li>
					<li>
						you consent to the jurisdiction of the federal district court for the district your address is in or, if your
						address is outside the United States, for any judicial district in which MapKiln may be found;
					</li>
					<li>you will accept service of process from the person who sent the notice, or from that person’s agent.</li>
				</ul>
			</div>
			<NoticeFields fields={SIGNATURE} bind:values {prefix} disabled={busy} />
			{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
			<Button type="submit" size="lg" class="self-start" disabled={busy}>
				{#if busy}<Busy>Sending</Busy>{:else}Send counter-notice{/if}
			</Button>
		</form>
	{/if}
</section>
