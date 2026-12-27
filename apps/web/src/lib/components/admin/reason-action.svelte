<!--
	An admin action that asks why first (PLAN D46): its button opens a dialog that says what the
	action does, with a field for the reason, which the audit log keeps before the action runs, and
	any other field the action needs. The form posts to the page's action, as every admin form does.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { REASON_MAX_LENGTH, WORLD_FORM } from '../../admin/forms';
	import { Button } from '../ui/button/index.js';
	import * as Dialog from '../ui/dialog/index.js';
	import { Input } from '../ui/input/index.js';
	import UnavailableButton from '../unavailable-button.svelte';

	let {
		label,
		title,
		says,
		action,
		fields,
		reasonName = WORLD_FORM.reason,
		destructive = false,
		unavailable,
		extra,
	}: {
		/** The button's words, and the dialog's submit button's. */
		label: string;
		title: string;
		/** What the action does, in a sentence or two. */
		says: string;
		/** The page's form action, `?/name`. */
		action: string;
		/** What the form sends besides the reason, such as the world it is about. */
		fields: Record<string, string>;
		reasonName?: string;
		destructive?: boolean;
		/** Why the action cannot be taken; nothing while it can. */
		unavailable?: string;
		/** Fields the action needs before the reason. */
		extra?: Snippet;
	} = $props();

	let open = $state(false);
	const id = $props.id();
</script>

{#if unavailable}
	<UnavailableButton variant="outline" size="sm" {unavailable}>{label}</UnavailableButton>
{:else}
	<Button variant="outline" size="sm" onclick={() => (open = true)}>{label}</Button>
{/if}

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<form method="POST" {action} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>{title}</Dialog.Title>
				<Dialog.Description>{says}</Dialog.Description>
			</Dialog.Header>
			{#each Object.entries(fields) as [name, value] (name)}
				<input type="hidden" {name} {value} />
			{/each}
			{@render extra?.()}
			<div class="flex flex-col gap-1.5">
				<label for="{id}-reason" class="text-sm font-medium">Reason</label>
				<Input id="{id}-reason" name={reasonName} required maxlength={REASON_MAX_LENGTH} aria-describedby="{id}-reason-note" />
				<span id="{id}-reason-note" class="text-fg-muted text-sm">Recorded in the audit log before the action runs.</span>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" variant={destructive ? 'destructive' : 'default'}>{label}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
