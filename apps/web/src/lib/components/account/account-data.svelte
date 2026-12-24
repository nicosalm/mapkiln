<!--
	What an account takes with it and how it ends (PLAN D38, D92): everything exported as one
	archive, and the account deleted permanently, asked first with the export offered beside it.
-->
<script lang="ts">
	import Busy from '../busy.svelte';
	import * as AlertDialog from '../ui/alert-dialog/index.js';
	import { Button } from '../ui/button/index.js';
	import { SETTING_ROW } from './rows';

	let {
		exporting,
		deleting,
		onexport,
		ondelete,
	}: {
		exporting: boolean;
		deleting: boolean;
		onexport: () => void;
		/** Asked for and confirmed. The account going takes this page with it. */
		ondelete: () => void;
	} = $props();

	let confirming = $state(false);
</script>

<div class="flex flex-col gap-5">
	<div class={SETTING_ROW}>
		<div class="flex flex-col">
			<span class="font-medium">Export everything</span>
			<span class="text-fg-muted text-xs">Export a zip file of every world you own and your account details.</span>
		</div>
		<Button variant="outline" size="sm" disabled={exporting} onclick={onexport}>
			{#if exporting}<Busy>Exporting</Busy>{:else}Export{/if}
		</Button>
	</div>
	<div class="{SETTING_ROW} border-t pt-5">
		<div class="flex flex-col">
			<span class="font-medium">Delete account</span>
			<span class="text-fg-muted text-xs">Permanently delete your account and all the worlds you own.</span>
		</div>
		<Button variant="destructive" size="sm" onclick={() => (confirming = true)}>Delete account</Button>
	</div>
</div>

<AlertDialog.Root
	open={confirming}
	onOpenChange={(open) => {
		if (!deleting) confirming = open;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete your account?</AlertDialog.Title>
			<AlertDialog.Description>
				This will permanently delete all of your worlds, including any in the trash, and remove you from worlds that others shared with you. This cannot be undone. Export everything first to keep your worlds as files.
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={deleting}>Cancel</AlertDialog.Cancel>
			<Button variant="outline" disabled={exporting || deleting} onclick={onexport}>
				{#if exporting}<Busy>Exporting</Busy>{:else}Export first{/if}
			</Button>
			<Button variant="destructive" disabled={exporting || deleting} onclick={ondelete}>
				{#if deleting}<Busy>Deleting</Busy>{:else}Delete account{/if}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
