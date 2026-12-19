<!--
	Reporting a world from its view (PLAN D86, D130): the button opens the report, and once the
	person has reported the world it stays, dimmed, and says so.
-->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { Button } from '../components/ui/button/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { type FlagKind, isFlagKind } from '../gallery/flags';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import ReportDialog from './report-dialog.svelte';

	let {
		worldId,
		worldName,
		reported = $bindable(),
	}: {
		worldId: string;
		worldName: string;
		/** What the person reported it as, once they have. */
		reported?: FlagKind;
	} = $props();

	const LABEL = 'Report';
	const REPORTED = 'You reported this world';

	let open = $state(false);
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

<ReportDialog
	bind:open
	target={{ kind: 'world', id: worldId, name: worldName }}
	onreported={(kind) => {
		if (isFlagKind(kind)) reported = kind;
	}}
/>
