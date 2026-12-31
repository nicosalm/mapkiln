<!--
	The form the footer's Contact and Feedback open (PLAN D93). Someone signed in is replied to at
	their account's address; anyone else gives one, which feedback can do without. What was typed
	stays until it is sent, so closing the form loses nothing.
-->
<script lang="ts">
	import { TURNSTILE_SITE_KEY } from '$app/env/public';
	import { page } from '$app/state';
	import { CaptchaTokens } from '../account/captcha';
	import { accountSession } from '../account/session.svelte';
	import Turnstile from '../components/account/turnstile.svelte';
	import Busy from '../components/busy.svelte';
	import LengthCount from '../components/length-count.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Input } from '../components/ui/input/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import { notify } from '../notify';
	import { ShownError } from '../worlds/cloud';
	import { SUPPORT_MESSAGE_MAX_LENGTH, type SupportKind, sendSupportMessage, TRY_AGAIN_OR_WRITE } from './support';

	let {
		open = $bindable(false),
		kind,
		send = fetch,
	}: {
		open?: boolean;
		kind: SupportKind;
		send?: typeof fetch;
	} = $props();

	const WORDS: Record<SupportKind, { title: string; lead?: string; send: string; sent: string; failed: string }> = {
		contact: { title: 'Contact', send: 'Send message', sent: 'Message sent', failed: 'Could not send the message' },
		feedback: {
			title: 'Feedback',
			lead: 'Sharing feedback helps improve the experience for you and others.',
			send: 'Send feedback',
			sent: 'Feedback sent',
			failed: 'Could not send the feedback',
		},
	};

	let message = $state('');
	let typedEmail = $state('');
	let busy = $state(false);
	const captcha = new CaptchaTokens();

	const words = $derived(WORDS[kind]);
	const accountEmail = $derived(accountSession.account?.email);
	const checked = $derived(TURNSTILE_SITE_KEY !== undefined && !accountSession.account);
	const emailNeeded = $derived(kind === 'contact');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		try {
			await sendSupportMessage(
				{
					kind,
					message,
					email: accountEmail ?? (typedEmail.trim() || undefined),
					route: page.route.id ?? undefined,
					captchaToken: checked ? await captcha.take() : undefined,
				},
				send,
			);
			message = '';
			open = false;
			notify.success(words.sent);
		} catch (error) {
			notify.error(words.failed, {
				description: error instanceof ShownError ? error.message : TRY_AGAIN_OR_WRITE,
			});
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-md">
		<form class="flex flex-col gap-4" onsubmit={(event) => void submit(event)}>
			<Dialog.Header>
				<Dialog.Title>{words.title}</Dialog.Title>
				{#if words.lead}<Dialog.Description>{words.lead}</Dialog.Description>{/if}
			</Dialog.Header>
			<div class="flex flex-col gap-2">
				<label for="support-message" class="font-medium">Message</label>
				<Textarea
					id="support-message"
					class="max-h-[40dvh] min-h-32"
					bind:value={message}
					maxlength={SUPPORT_MESSAGE_MAX_LENGTH}
					required
					aria-describedby="support-message-count"
				/>
				<LengthCount id="support-message-count" value={message} max={SUPPORT_MESSAGE_MAX_LENGTH} />
			</div>
			{#if accountEmail}
				<p class="text-fg-muted">Replies go to {accountEmail}.</p>
			{:else}
				<!-- A block, so the check's box takes no gap while it is empty, as it is unless Cloudflare asks something of the person. -->
				<div>
					<div class="flex flex-col gap-2">
						<label for="support-email" class="font-medium">Email</label>
						<Input
							id="support-email"
							type="email"
							autocomplete="email"
							bind:value={typedEmail}
							placeholder={emailNeeded ? 'you@example.com' : 'Optional'}
							required={emailNeeded}
						/>
					</div>
					{#if checked && TURNSTILE_SITE_KEY}<Turnstile siteKey={TURNSTILE_SITE_KEY} tokens={captcha} action="support" />{/if}
				</div>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" disabled={busy} onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={busy}>
					{#if busy}<Busy>Sending</Busy>{:else}{words.send}{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
