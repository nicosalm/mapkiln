<!--
	The rules the gallery and accounts are held to (PLAN D130), for staff: each under a name to look
	it up by, beside the others that govern the same thing, and what is not checked at all. The
	figures are those Postgres enforces.
-->
<script lang="ts">
	import { RULE_COLUMNS } from '#lib/admin/rules.js';
	import { tabTitle } from '#lib/components/site/site.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
</script>

<svelte:head>
	<title>{tabTitle('Rules', 'Admin panel')}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
		{#each RULE_COLUMNS as groups, index (index)}
			<div class="flex flex-col gap-4">
				{#each groups as group (group.id)}
					<section aria-labelledby="rules-{group.id}" class={PAGE_PANEL}>
						<div class={PAGE_PANEL_HEADER}><h2 id="rules-{group.id}" class={PANEL_TITLE}>{group.title}</h2></div>
						<div class={PAGE_PANEL_BODY}>
							<dl class="flex flex-col divide-y">
								{#each group.rules as rule (rule.name)}
									<div class="grid gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[8rem_minmax(0,1fr)]">
										<dt class="font-medium">{rule.name}</dt>
										<dd class="text-fg-muted">{rule.text}</dd>
									</div>
								{/each}
							</dl>
						</div>
					</section>
				{/each}
			</div>
		{/each}
	</div>
</div>
