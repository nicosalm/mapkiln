<!--
	Reporting a person from their profile (PLAN D130). Once reported in this visit, the button
	stays, dimmed, and says so.
-->
<script lang="ts">
	import ReportButton from './report-button.svelte';
	import ReportDialog from './report-dialog.svelte';

	let { accountId, name }: { accountId: string; name: string } = $props();

	const REPORTED = 'You reported this account';

	let open = $state(false);
	let reported = $state(false);
</script>

<ReportButton {reported} reportedLabel={REPORTED} onopen={() => (open = true)} />

<ReportDialog bind:open target={{ kind: 'account', id: accountId, name }} onreported={() => (reported = true)} />
