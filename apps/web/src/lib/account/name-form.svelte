<!--
	Asks for a display name where other people are about to see it: in the Share dialog, and before
	joining a world.
-->
<script lang="ts">
	import Busy from '../components/busy.svelte';
	import LengthCount from '../components/length-count.svelte';
	import { Button } from '../components/ui/button/index.js';
	import { Input } from '../components/ui/input/index.js';
	import { DISPLAY_NAME_MAX_LENGTH } from './limits';
	import { saveOwnName } from './own-name';

	let {
		action,
		busyLabel,
		takesFocus = false,
		onsaved,
		save = saveOwnName,
	}: {
		/** The button's label, and its label while the name is being saved. */
		action: string;
		busyLabel: string;
		/** Whether the field takes the keyboard when it appears. */
		takesFocus?: boolean;
		onsaved: () => void;
		save?: (name: string) => Promise<string | undefined>;
	} = $props();

	/** Makes the browser reject a name that contains only spaces. */
	const NOT_BLANK = '.*\\S.*';

	let name = $state('');
	let saving = $state(false);
	let refusal = $state<string | undefined>(undefined);
	let field = $state<HTMLInputElement | null>(null);

	$effect(() => {
		if (takesFocus) field?.focus();
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		saving = true;
		refusal = await save(name);
		saving = false;
		if (refusal === undefined) onsaved();
	}
</script>

<form class="flex flex-col gap-1.5" onsubmit={(event) => void submit(event)}>
	<label for="own-name" class="text-sm font-medium">Display name</label>
	<div class="flex gap-2">
		<Input
			id="own-name"
			bind:ref={field}
			bind:value={name}
			required
			pattern={NOT_BLANK}
			maxlength={DISPLAY_NAME_MAX_LENGTH}
			autocomplete="name"
			aria-describedby="own-name-count own-name-hint"
		/>
		<Button type="submit">{#if saving}<Busy>{busyLabel}</Busy>{:else}{action}{/if}</Button>
	</div>
	<LengthCount id="own-name-count" value={name} max={DISPLAY_NAME_MAX_LENGTH} />
	<span id="own-name-hint" class="text-fg-muted text-sm">This is the name other members will see.</span>
	{#if refusal}<p role="alert" class="text-danger-text text-sm">{refusal}</p>{/if}
</form>
