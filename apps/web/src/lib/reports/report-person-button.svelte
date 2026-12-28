<!--
	Reporting a person from their profile (PLAN D130), written out as a quiet line at the foot of
	what the profile says of them. Once reported in this visit, the line stays, dimmed, and says so.
-->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { Button } from '../components/ui/button/index.js';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import ReportDialog from './report-dialog.svelte';

	let { accountId, name }: { accountId: string; name: string } = $props();

	const REPORTED = 'You reported this account';

	let open = $state(false);
	let reported = $state(false);
</script>

<!-- Drawn out by the button's own padding, so its icon stands under the icons above it. -->
<Button
	variant="ghost"
	size="sm"
	class={['text-fg-muted -ml-2.5 w-fit', UNAVAILABLE]}
	aria-disabled={reported ? 'true' : undefined}
	onclick={() => {
		if (!reported) open = true;
	}}
>
	<FlagIcon />{reported ? REPORTED : 'Report'}
</Button>

<ReportDialog bind:open target={{ kind: 'account', id: accountId, name }} onreported={() => (reported = true)} />
