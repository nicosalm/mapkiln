<!--
	The changelog (PLAN D98): what each release brought, newest first, a panel for each with its
	changes grouped by the part of MapKiln they are in. Headed as the gallery is (D115). The notes
	of 1.0.0 are a draft; the red note marks them until Nico writes those that go out (D96).
-->
<script lang="ts">
	import { RELEASES } from '#lib/components/site/changelog.js';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { CHANGELOG_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';

	const idOf = (version: string) => `version-${version.replaceAll('.', '-')}`;
</script>

<svelte:head>
	<title>{pageTitle(CHANGELOG_PATH)}</title>
</svelte:head>

<PageHead title={PUBLIC_PAGE_WORDS[CHANGELOG_PATH].name} />

<div class={PAGE_COLUMN}>
	<TodoNote>
		Draft of 1.0.0’s notes, written from what is built, dated the day they were drafted. They wait for Nico’s read
		(D96), and the date is set on release.
	</TodoNote>
	{#each RELEASES as release (release.version)}
		<section aria-labelledby={idOf(release.version)} class={PAGE_PANEL}>
			<div class={PAGE_PANEL_HEADER}>
				<h2 id={idOf(release.version)} class={PANEL_TITLE}>
					Version {release.version} (<time datetime={release.date}>{release.date}</time>)
				</h2>
			</div>
			<div class={PAGE_PANEL_BODY}>
				{#each release.groups as group (group.label)}
					<div class="flex flex-col gap-1.5">
						<h3 class="font-medium">{group.label}</h3>
						<ul class="text-fg-muted flex list-disc flex-col gap-1 pl-4">
							{#each group.changes as change (change)}<li>{change}</li>{/each}
						</ul>
					</div>
				{/each}
			</div>
		</section>
	{/each}
</div>
