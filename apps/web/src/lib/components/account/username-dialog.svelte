<!--
	Changing the username (PLAN D125). It is kept apart from the profile's other fields because it
	moves the profile to a new address, and the dialog says so before anything changes.
-->
<script lang="ts">
	import { USERNAME_MAX_LENGTH } from '../../account/limits';
	import { USERNAME_FORM } from '../../account/settings.svelte';
	import Busy from '../busy.svelte';
	import LengthCount from '../length-count.svelte';
	import { Button } from '../ui/button/index.js';
	import * as Dialog from '../ui/dialog/index.js';
	import * as InputGroup from '../ui/input-group/index.js';
	import UnavailableButton from '../unavailable-button.svelte';

	let {
		open = $bindable(false),
		username,
		error,
		saving,
		onsave,
		onclose,
	}: {
		open?: boolean;
		/** The username as saved. */
		username: string;
		error?: string;
		saving: boolean;
		/** Changes the username; true once changed. */
		onsave: (typed: string) => Promise<boolean>;
		/** Called as the dialog closes, so its error goes with it. */
		onclose: () => void;
	} = $props();

	const SAME_USERNAME = 'This is your username now';

	let typed = $state('');
	const unchanged = $derived(typed.trim() === username);

	$effect(() => {
		if (open) typed = username;
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (unchanged || saving) return;
		if (await onsave(typed)) open = false;
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) onclose();
	}}
>
	<Dialog.Content class="sm:max-w-md">
		<form onsubmit={(event) => void save(event)} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Change username</Dialog.Title>
				<Dialog.Description>Your profile moves to a new address. Links to the old one stop working.</Dialog.Description>
			</Dialog.Header>
			<div class="flex flex-col gap-2">
				<label for="new-username" class="font-medium">Username</label>
				<InputGroup.Root>
					<InputGroup.Addon><InputGroup.Text>@</InputGroup.Text></InputGroup.Addon>
					<InputGroup.Input
						id="new-username"
						bind:value={() => typed, (next) => (typed = next.toLowerCase())}
						maxlength={USERNAME_MAX_LENGTH}
						autocomplete="username"
						autocapitalize="none"
						spellcheck={false}
						aria-describedby="new-username-form new-username-count new-username-error"
						aria-invalid={error ? true : undefined}
					/>
				</InputGroup.Root>
				<span class="flex justify-between gap-4">
					<span id="new-username-form" class="text-fg-muted text-xs">{USERNAME_FORM}</span>
					<LengthCount id="new-username-count" value={typed} max={USERNAME_MAX_LENGTH} />
				</span>
				{#if error}<p id="new-username-error" role="alert" class="text-danger-text text-sm">{error}</p>{/if}
			</div>
			<Dialog.Footer>
				<Button
					type="button"
					variant="ghost"
					disabled={saving}
					onclick={() => {
						open = false;
						onclose();
					}}>Cancel</Button
				>
				<UnavailableButton type="submit" disabled={saving} unavailable={unchanged ? SAME_USERNAME : undefined}>
					{#if saving}<Busy>Changing</Busy>{:else}Change username{/if}
				</UnavailableButton>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
