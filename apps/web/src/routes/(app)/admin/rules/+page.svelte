<!--
	The rules the gallery and accounts are held to (PLAN D130), for staff: what is enforced, with
	the figures Postgres enforces, and what is not checked at all.
-->
<script lang="ts">
	import { RULE_GROUPS } from '#lib/admin/rules.js';
	import { tabTitle } from '#lib/components/site/site.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
</script>

<svelte:head>
	<title>{tabTitle('Rules', 'Admin')}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	{#each RULE_GROUPS as group (group.id)}
		<section aria-labelledby="rules-{group.id}" class={PAGE_PANEL}>
			<div class={PAGE_PANEL_HEADER}><h2 id="rules-{group.id}" class={PANEL_TITLE}>{group.title}</h2></div>
			<div class={PAGE_PANEL_BODY}>
				<ul class="flex flex-col divide-y" aria-label={group.title}>
					{#each group.rules as rule (rule)}
						<li class="py-2.5 first:pt-0 last:pb-0">{rule}</li>
					{/each}
				</ul>
			</div>
		</section>
	{/each}
</div>
