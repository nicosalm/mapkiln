<!--
	Flagging a world from the gallery (PLAN D86): a reason, a note if wanted, and the flag goes to
	staff to review. Once flagged, the button stays, dimmed, and says so.
-->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { FLAG_NOTE_MAX_LENGTH } from '../account/limits';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { notify } from '../notify';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import { ShownError } from '../worlds/cloud';
	import { FLAG_KINDS, FLAG_LABELS, type FlagKind, isFlagKind } from './flags';

	let {
		worldName,
		flagged = $bindable(),
		flag,
	}: {
		worldName: string;
		/** What the person flagged it as, once they have. */
		flagged?: FlagKind;
		flag: (kind: FlagKind, note: string) => Promise<void>;
	} = $props();

	const LABEL = 'Flag';
	const FLAGGED = 'You flagged this world';

	let open = $state(false);
	let kind = $state<FlagKind | undefined>(undefined);
	let note = $state('');
	let busy = $state(false);

	function start() {
		if (flagged) return;
		kind = undefined;
		note = '';
		open = true;
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!kind || busy) return;
		busy = true;
		try {
			await flag(kind, note);
			flagged = kind;
			open = false;
			notify.success('Flagged for review');
		} catch (error) {
			notify.error('Could not flag this world', {
				description: error instanceof ShownError ? error.message : 'Try again.',
			});
		} finally {
			busy = false;
		}
	}
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon"
				aria-label={flagged ? FLAGGED : LABEL}
				aria-disabled={flagged ? 'true' : undefined}
				class={UNAVAILABLE}
				onclick={start}
			>
				<FlagIcon />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom">{flagged ? FLAGGED : LABEL}</Tooltip.Content>
</Tooltip.Root>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={send} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Flag “{worldName}”</Dialog.Title>
				<Dialog.Description>MapKiln staff review every flag. Nothing changes until they do.</Dialog.Description>
			</Dialog.Header>
			<div class="flex flex-col gap-1.5">
				<span id="flag-kind" class="text-sm font-medium">Reason</span>
				<ToggleGroup.Root
					type="single"
					variant="outline"
					value={kind}
					onValueChange={(value) => {
						kind = isFlagKind(value) ? value : undefined;
					}}
					aria-labelledby="flag-kind"
					class="flex-wrap"
				>
					{#each FLAG_KINDS as option (option)}
						<ToggleGroup.Item value={option}>{FLAG_LABELS[option]}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>
			<div class="flex flex-col gap-1.5">
				<label for="flag-note" class="text-sm font-medium">Details</label>
				<Textarea id="flag-note" bind:value={note} maxlength={FLAG_NOTE_MAX_LENGTH} placeholder="Optional" />
			</div>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={!kind || busy}>Flag</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
