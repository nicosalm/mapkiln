<!--
	Help (PLAN D98): how a map is begun, what each tool does, the editor's keys, exporting and
	sharing. The stages, the tools and the keys are read from the editor's own lists, so the page
	says what the editor does. Its other copy is a draft under PLAN D96; the red notes mark what
	is still to come and are removed before launch.
-->
<script lang="ts">
	import { DEFAULT_CONTENT_PACK } from '@map/packs';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle, WORLDS_PATH } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { keyGroups } from '#lib/editor/key-list.js';
	import KeyList from '#lib/editor/key-list.svelte';
	import KeyedText from '#lib/editor/keyed-text.svelte';
	import ShortcutHint from '#lib/editor/shortcut-hint.svelte';
	import { SHORTCUTS } from '#lib/editor/shortcuts.js';
	import { STAGES } from '#lib/editor/stages.js';
	import { TOOLS, type ToolDef, toolHint, toolLabel } from '#lib/editor/tools.js';
	import { IMAGE_SIZES } from '#lib/export/sizes.js';
	import { PAGE_CARD } from '#lib/styles/surfaces.js';

	const HELP = '/help';
	const SECTIONS = [
		{ id: 'start', label: 'Getting started' },
		{ id: 'tools', label: 'Tools' },
		{ id: 'keys', label: 'Keyboard shortcuts' },
		{ id: 'export', label: 'Export' },
		{ id: 'sharing', label: 'Sharing' },
		{ id: 'questions', label: 'Questions' },
	] as const;

	/** The tools are called what the content pack a new world names calls them. */
	const content = DEFAULT_CONTENT_PACK;
	/** Lists set as the page's own sentences set theirs, with no comma before the last. */
	const LIST_LOCALE = 'en-GB';
	const all = new Intl.ListFormat(LIST_LOCALE, { style: 'long', type: 'conjunction' });
	const any = new Intl.ListFormat(LIST_LOCALE, { style: 'long', type: 'disjunction' });

	/** Each stage with the tools that are its own, then those at hand in every stage. */
	const toolGroups: { id: string; label: string; tools: ToolDef[] }[] = [
		...STAGES.map((stage) => ({
			id: stage.id,
			label: stage.label,
			tools: TOOLS.filter((tool) => tool.stages?.[0] === stage.id),
		})).filter((group) => group.tools.length > 0),
		{ id: 'every', label: 'In every stage', tools: TOOLS.filter((tool) => !tool.stages) },
	];
	const withOptions = all.format(
		TOOLS.filter((tool) => tool.options).map((tool) => toolLabel(tool, content)),
	);
	const sizes = any.format(IMAGE_SIZES.map((size) => size.label));

	/**
	 * A group of terms as a tile (PLAN D131): its name in a bar over rows set apart by rules, each
	 * term with what it means beside it on its own line, where there is room.
	 */
	const TERMS = `${PAGE_CARD} overflow-hidden`;
	const TERMS_HEAD = 'bg-surface border-b px-4 py-2 text-sm font-semibold';
	const TERM_ROW = 'grid gap-x-6 gap-y-1 border-b px-4 py-2.5 last:border-b-0 sm:grid-cols-[10rem_minmax(0,1fr)]';
	const TERM = 'flex items-center gap-2 font-semibold';
</script>

<svelte:head>
	<title>{pageTitle(HELP)}</title>
</svelte:head>

<PolicyPage title="Help" sections={SECTIONS}>
	{#snippet intro()}
		<p>{PUBLIC_PAGE_WORDS[HELP].summary}</p>
		<TodoNote>
			Draft. The stages, tools and keys below are read from the editor itself; the rest is written from PLAN D98 and waits
			for Nico’s read (D96).
		</TodoNote>
	{/snippet}

	<PolicySection id="start" title="Getting started">
		<p>
			Start drawing on the home page opens a blank world in the editor, with nothing to sign up for. Take the Land tool,
			drag round the shape of a coast and close the outline, and it fills with land.
		</p>
		<p>
			MapKiln then draws the coast, the rivers that drain the land and its relief. Paint a range with the Relief tool
			and the rivers change course round it.
		</p>
		<p>
			New world on <a href={WORLDS_PATH}>Your worlds</a> can begin with a starter continent instead. It is generated from
			the world’s seed and made of ordinary strokes, so any part of it can be painted over.
		</p>
		<p>The editor works in stages, chosen at the top of the page.</p>
		<div class={TERMS}>
			<h3 class={TERMS_HEAD}>Stages</h3>
			<dl>
				{#each STAGES as stage (stage.id)}
					<div class={TERM_ROW}>
						<dt class={TERM}>{stage.label} <ShortcutHint binding={stage.shortcut} /></dt>
						<dd class="text-fg-muted">{stage.hint}</dd>
					</div>
				{/each}
			</dl>
		</div>
		<p>
			A world started without an account is kept in this browser. Sign in and it moves to your account, where it is saved
			as you work.
		</p>
		<p>The editor needs a screen larger than a phone’s and a mouse or pen.</p>
	</PolicySection>

	<PolicySection id="tools" title="Tools">
		{#each toolGroups as group (group.id)}
			<div class={TERMS}>
				<h3 class={TERMS_HEAD}>{group.label}</h3>
				<dl>
					{#each group.tools as tool (tool.id)}
						<div class={TERM_ROW}>
							<dt class={TERM}>{toolLabel(tool, content)} <ShortcutHint binding={tool.shortcut} /></dt>
							<dd class="text-fg-muted"><KeyedText words={toolHint(tool, tool.stages?.[0] ?? STAGES[0].id, content)} /></dd>
						</div>
					{/each}
				</dl>
			</div>
		{/each}
		<p>
			{withOptions} each show what they paint or place in a bar over the map. Click an option there or press its number.
		</p>
	</PolicySection>

	<PolicySection id="keys" title="Keyboard shortcuts">
		<p>The editor shows this list at <ShortcutHint binding={SHORTCUTS.keys} />.</p>
		<div class="text-base"><KeyList groups={keyGroups(content)} id="help-keys" class="sm:columns-2" framed /></div>
	</PolicySection>

	<PolicySection id="export" title="Export">
		<p>
			Export image saves the map as a PNG, {sizes} wide. Export SVG saves a document in which the names, roads and marks
			are vectors over an image of the terrain.
		</p>
		<p>
			Both are cropped to the land, in the style the world is drawn in and the light or dark theme on
			screen. With the frame, the title, the north arrow or the scale bar turned on in the Style menu, they show the whole
			sheet.
		</p>
		<p>
			The Free plan exports images up to 4K. SVG and 8K come with Supporter. A world’s exports follow its
			owner’s plan, whoever exports it. What you may do with an export is set out in the <a href="/license">License</a>.
		</p>
		<p>
			Export backup saves the world itself as a .world file. Import on <a href={WORLDS_PATH}>Your worlds</a> opens such a
			file as a new world.
		</p>
	</PolicySection>

	<PolicySection id="sharing" title="Sharing">
		<p>
			Share, in a world’s top bar, lists who is in the world. Its owner invites others by a link or by email, to edit it or
			to view it, and can change a person’s role or remove them.
		</p>
		<p>Everyone in a world sees each change as it is made, and where the others are pointing.</p>
		<p>
			Link lets anyone who has the world’s link view it without an account. Gallery lists the world in the
			<a href="/gallery">gallery</a> for anyone to find.
		</p>
		<p>Only a world’s owner pays for a plan. Editors and viewers never do.</p>
		<p>
			Version history keeps a version of a world each day it is edited, and saves one by name when asked. Restoring a
			version adds it as a new change, so it can be undone.
		</p>
	</PolicySection>

	<PolicySection id="questions" title="Questions">
		<TodoNote>
			The questions people ask, written once there are some, and where to write with one that is not here: the support
			address and the Contact page (PLAN D93, D98).
		</TodoNote>
	</PolicySection>
</PolicyPage>
