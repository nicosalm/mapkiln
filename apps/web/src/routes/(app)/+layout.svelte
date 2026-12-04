<!--
	The signed-in pages, Your worlds, Account and Admin: the editor's family (PLAN D108), each page
	under the editor's bar, set in the interface's face and at the editor's sizes, with no footer.
-->
<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<div class="bg-surface-sunken h-full overflow-y-auto">
	<div class="flex min-h-full flex-col">
		{@render children()}
	</div>
</div>
