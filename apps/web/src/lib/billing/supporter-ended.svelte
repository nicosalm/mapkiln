<!--
	The word that Supporter has ended, over Your worlds the next time they are opened (PLAN D162): what
	stays, which is every world and every tool, and the free plan the account is on again. The thanks'
	twin, with its chest shut and no confetti.
-->
<script lang="ts">
	import { HISTORY_GRACE_DAYS, TIER_ENTITLEMENTS } from '../account/limits';
	import { CHEST_SHUT } from '../components/brand/scenes/chest-shut';
	import { PRICING_PATH } from '../components/site/site';
	import { Button } from '../components/ui/button/index.js';
	import { TAG } from '../styles/surfaces.js';
	import { PLAN_ROWS } from './plan-rows';
	import SupporterDialog from './supporter-dialog.svelte';

	let { open = $bindable() }: { open: boolean } = $props();
</script>

<SupporterDialog
	bind:open
	title="Your Supporter plan has ended"
	text="You keep all of your worlds and can still edit them with every tool, style and typeface. You can support MapKiln again at any time."
	scene={CHEST_SHUT}
	tier="free"
	rows={PLAN_ROWS}
	note={`The limits on worlds and editors apply only to new ones. Versions older than ${TIER_ENTITLEMENTS.free.historyDays} days are deleted ${HISTORY_GRACE_DAYS} days after your plan ends.`}
>
	{#snippet standing()}<span class={TAG}>Your plan</span>{/snippet}
	{#snippet action()}<Button variant="outline" href={PRICING_PATH}>See pricing</Button>{/snippet}
</SupporterDialog>
