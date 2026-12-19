<!--
	The rules the gallery and accounts are held to (PLAN D130), for staff: what is enforced, with
	the figures Postgres enforces, and what is not checked at all.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { RULE_GROUPS } from '#lib/admin/rules.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
</script>

<svelte:head>
	<title>Rules · Admin · {SITE.name}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	{#each RULE_GROUPS as group (group.id)}
		<section aria-labelledby="rules-{group.id}" class={PAGE_PANEL}>
			<div class={PAGE_PANEL_HEADER}><h2 id="rules-{group.id}" class={PANEL_TITLE}>{group.title}</h2></div>
			<ul class="{PAGE_PANEL_BODY} list-disc gap-2 pl-8">
				{#each group.rules as rule (rule)}
					<li>{rule}</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
