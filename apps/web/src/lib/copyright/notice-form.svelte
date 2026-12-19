<!--
	The form that sends a copyright notice (PLAN D92), open to anyone: the world, the work, what
	infringes it, who says so, and their name typed under the two statements a notice has to make.
	Once sent, the form gives way to what happens next.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { untrack } from 'svelte';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import NoticeFields, { type NoticeField } from './notice-fields.svelte';
	import { NOTICE_MESSAGES, NoticeSchema, sendNotice } from './notices';

	let {
		send = fetch,
		initial = {},
		inDialog = false,
		oncancel,
	}: {
		send?: typeof fetch;
		/** Fields already known where the form is opened, such as the world's link from a report. */
		initial?: Record<string, string>;
		/** Set in a dialog, at the dialog's size and across its width, rather than in a page's reading column. */
		inDialog?: boolean;
		/** Closes the dialog the form is set in, which then ends in the dialog's footer. */
		oncancel?: () => void;
	} = $props();

	const FIELDS: NoticeField[] = [
		{ key: 'world', label: 'World link', placeholder: `${SITE.url}/w/...` },
		{ key: 'work', label: 'Copyrighted work', long: true },
		{ key: 'infringing', label: 'Infringing material', long: true },
		{ key: 'name', label: 'Your name', autocomplete: 'name' },
		{ key: 'email', label: 'Email address', type: 'email', autocomplete: 'email' },
		{ key: 'address', label: 'Postal address', long: true, optional: true, autocomplete: 'street-address' },
		{ key: 'phone', label: 'Telephone number', type: 'tel', optional: true, autocomplete: 'tel' },
	];
	const SIGNATURE: NoticeField[] = [{ key: 'signature', label: 'Signature: your full name' }];

	let values = $state<Record<string, string>>(untrack(() => ({ ...initial })));
	let busy = $state(false);
	let sent = $state(false);
	let message = $state<string | undefined>(undefined);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const notice = NoticeSchema.safeParse({ address: '', phone: '', ...values });
		if (!notice.success) {
			message = NOTICE_MESSAGES.invalid;
			return;
		}
		busy = true;
		message = undefined;
		const refused = await sendNotice(notice.data, send);
		busy = false;
		if (refused) message = refused.message;
		else sent = true;
	}
</script>

{#if sent}
	<p role="status" class={inDialog ? 'text-sm' : undefined}>
		Your notice was sent. MapKiln’s staff read each one, and write to the address you gave if they need to know more.
	</p>
{:else}
	<form
		class={inDialog ? 'flex flex-col gap-4 text-sm' : 'flex max-w-xl flex-col gap-5 text-base'}
		aria-label="Copyright notice"
		onsubmit={submit}
	>
		<NoticeFields fields={FIELDS} bind:values prefix="notice" disabled={busy} />
		<div class="flex flex-col gap-2">
			<p>Typing your name below signs this notice. By signing it you state that:</p>
			<ul class="flex list-disc flex-col gap-1 pl-5">
				<li>
					you believe in good faith that the use you complain of is not authorized by the copyright’s owner, its agent or
					the law;
				</li>
				<li>
					the notice is accurate and, under penalty of perjury, you are the owner of the right you say is infringed or are
					authorized to act for its owner.
				</li>
			</ul>
		</div>
		<NoticeFields fields={SIGNATURE} bind:values prefix="notice" disabled={busy} />
		{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
		{#if inDialog}
			<Dialog.Footer>
				{#if oncancel}<Button type="button" variant="ghost" onclick={oncancel}>Cancel</Button>{/if}
				<Button type="submit" disabled={busy}>
					{#if busy}<Busy>Sending</Busy>{:else}Send notice{/if}
				</Button>
			</Dialog.Footer>
		{:else}
			<Button type="submit" size="lg" class="self-start" disabled={busy}>
				{#if busy}<Busy>Sending</Busy>{:else}Send notice{/if}
			</Button>
		{/if}
	</form>
{/if}
