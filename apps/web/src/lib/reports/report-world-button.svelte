<!--
	Reporting a world from its view (PLAN D86, D130): the button opens the report, and once the
	person has reported the world it stays, dimmed, and says so.
-->
<script lang="ts">
	import { type FlagKind, isFlagKind } from '../gallery/flags';
	import ReportButton from './report-button.svelte';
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

	const REPORTED = 'You reported this world';

	let open = $state(false);
</script>

<ReportButton reported={reported !== undefined} reportedLabel={REPORTED} onopen={() => (open = true)} />

<ReportDialog
	bind:open
	target={{ kind: 'world', id: worldId, name: worldName }}
	onreported={(kind) => {
		if (isFlagKind(kind)) reported = kind;
	}}
/>
