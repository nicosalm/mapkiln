<!--
	Reporting a person from their profile (PLAN D130). Once reported in this visit, the button
	stays, dimmed, and says so.
-->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { Button } from '../components/ui/button/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import ReportDialog from './report-dialog.svelte';

	let { accountId, name }: { accountId: string; name: string } = $props();

	const LABEL = 'Report';
	const REPORTED = 'You reported this account';

	let open = $state(false);
	let reported = $state(false);
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon"
				aria-label={reported ? REPORTED : LABEL}
				aria-disabled={reported ? 'true' : undefined}
				class={UNAVAILABLE}
				onclick={() => {
					if (!reported) open = true;
				}}
			>
				<FlagIcon />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom">{reported ? REPORTED : LABEL}</Tooltip.Content>
</Tooltip.Root>

<ReportDialog bind:open target={{ kind: 'account', id: accountId, name }} onreported={() => (reported = true)} />
