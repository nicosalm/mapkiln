<!--
	A listed world's description, whole, from its view (PLAN D86): its card in the gallery shows
	the first lines only. The button opens it in a dialog, under the world's name and its owner's.
-->
<script lang="ts">
	import ScrollTextIcon from '@lucide/svelte/icons/scroll-text';
	import { UNNAMED_USER } from '../account/initials';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';

	let {
		worldName,
		ownerName,
		description,
	}: {
		worldName: string;
		ownerName?: string;
		description: string;
	} = $props();

	const LABEL = 'Description';

	let open = $state(false);
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={LABEL} onclick={() => (open = true)}>
				<ScrollTextIcon />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom">{LABEL}</Tooltip.Content>
</Tooltip.Root>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{worldName}</Dialog.Title>
			<Dialog.Description>By {ownerName ?? UNNAMED_USER}</Dialog.Description>
		</Dialog.Header>
		<p class="text-sm break-words whitespace-pre-wrap">{description}</p>
	</Dialog.Content>
</Dialog.Root>
