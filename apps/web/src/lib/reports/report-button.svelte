<!-- The button that opens a report. Once the report is sent it stays, dimmed, and says so. -->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { Button } from '../components/ui/button/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { UNAVAILABLE } from '../styles/surfaces.js';

	let {
		reported,
		reportedLabel,
		onopen,
	}: {
		reported: boolean;
		/** What it says once the report is sent. */
		reportedLabel: string;
		onopen: () => void;
	} = $props();

	const label = $derived(reported ? reportedLabel : 'Report');
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon"
				aria-label={label}
				aria-disabled={reported ? 'true' : undefined}
				class={UNAVAILABLE}
				onclick={() => {
					if (!reported) onopen();
				}}
			>
				<FlagIcon />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom">{label}</Tooltip.Content>
</Tooltip.Root>
