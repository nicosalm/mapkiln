<!-- The sign-ups' columns with the dialog behind them, as Stats holds them, for a test to open and close. -->
<script lang="ts">
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Signups } from '../admin/signups';
	import DailyBars from '../components/admin/daily-bars.svelte';
	import SignupsDialog from '../components/admin/signups-dialog.svelte';

	let { days, load }: { days: { day: string; count: number }[]; load: () => Promise<Signups> } = $props();

	let open = $state(false);
	let byKeys = $state(false);
</script>

<Tooltip.Provider>
	<DailyBars
		title="Sign-ups a day"
		legend="Sign-ups per day"
		totalWords="sign-ups"
		{days}
		units={['account', 'accounts']}
		onopen={(_, keys) => {
			byKeys = keys;
			open = true;
		}}
	/>
	<SignupsDialog bind:open title="Sign-ups on Dec 1" {load} {byKeys} />
</Tooltip.Provider>
