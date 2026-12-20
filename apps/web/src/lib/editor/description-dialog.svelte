<!--
	A cloud world's description (PLAN D86), edited from the world's name in the editor's bar: what
	its card in the gallery and its page say of it, the same text the Share dialog edits.
-->
<script lang="ts">
	import { WORLD_DESCRIPTION_MAX_LENGTH } from '../account/limits';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import type { Supabase } from '../supabase/types';
	import { cloudWorldDescription, describeCloudWorld } from '../worlds/cloud';

	let {
		client,
		worldId,
		open = $bindable(false),
	}: { client: Supabase; worldId: string; open?: boolean } = $props();

	let text = $state('');
	let read = $state(false);
	let saving = $state(false);

	$effect(() => {
		if (!open) return;
		read = false;
		void cloudWorldDescription(client, worldId).then(
			(description) => {
				text = description;
				read = true;
			},
			() => {
				notify.error('Could not load the description', { description: TRY_AGAIN });
				open = false;
			},
		);
	});

	async function save(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		saving = true;
		try {
			await describeCloudWorld(client, worldId, text);
			open = false;
		} catch {
			notify.error('Could not save the description', { description: TRY_AGAIN });
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<form onsubmit={save} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Description</Dialog.Title>
				<Dialog.Description>Shown on the world's card in the gallery and on its page.</Dialog.Description>
			</Dialog.Header>
			<Textarea
				bind:value={text}
				aria-label="Description"
				maxlength={WORLD_DESCRIPTION_MAX_LENGTH}
				disabled={!read}
				placeholder="Optional"
			/>
			<Dialog.Footer>
				<Button type="button" variant="ghost" disabled={saving} onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={!read || saving}>
					{#if saving}<Busy>Saving</Busy>{:else}Save{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
