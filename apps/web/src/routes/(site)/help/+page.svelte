<!--
	Help (PLAN D98): how a map is begun, what each tool does, names and their Details, the Style
	menu and the world's settings, the editor's keys, exporting and sharing. The stages, the tools,
	the keys, the styles, the sheet's parts and the settings' groups are read from the editor's own
	lists, so the page says what the editor does.
-->
<script lang="ts">
	import { DEFAULT_CONTENT_PACK, SETTING_GROUPS, STYLE_PACKS } from '@map/packs';
	import { TYPEFACES } from '@map/text';
	import { largestPng, TIER_ENTITLEMENTS } from '#lib/account/limits.js';
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { COMPASS } from '#lib/components/brand/scenes/compass.js';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle, WORLDS_PATH } from '#lib/components/site/site.js';
	import { keyGroups } from '#lib/editor/key-list.js';
	import KeyList from '#lib/editor/key-list.svelte';
	import KeyedText from '#lib/editor/keyed-text.svelte';
	import ShortcutHint from '#lib/editor/shortcut-hint.svelte';
	import { SHORTCUTS } from '#lib/editor/shortcuts.js';
	import { STAGES } from '#lib/editor/stages.js';
	import { MENU_PARTS, PART_LABELS, TYPEFACE_NAMES } from '#lib/editor/style-parts.js';
	import { TOOLS, type ToolDef, toolHint, toolLabel } from '#lib/editor/tools.js';
	import { IMAGE_SIZES } from '#lib/export/sizes.js';
	import { PAGE_CARD } from '#lib/styles/surfaces.js';

	const HELP = '/help';
	const SECTIONS = [
		{ id: 'start', label: 'Getting started' },
		{ id: 'tools', label: 'Tools' },
		{ id: 'names', label: 'Names and Details' },
		{ id: 'style', label: 'Style' },
		{ id: 'settings', label: 'World settings' },
		{ id: 'keys', label: 'Keyboard shortcuts' },
		{ id: 'export', label: 'Export' },
		{ id: 'sharing', label: 'Sharing' },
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
	const styles = all.format(STYLE_PACKS.map((style) => style.name));
	const typefaces = all.format(TYPEFACES.map((typeface) => TYPEFACE_NAMES[typeface]));
	const parts = all.format(MENU_PARTS.map((part) => PART_LABELS[part]));
	const settingGroups = all.format(SETTING_GROUPS.map((group) => group.label.toLowerCase()));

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

<PolicyPage title="Help" summary={PUBLIC_PAGE_WORDS[HELP].summary} sections={SECTIONS}>
	{#snippet emblem()}<InkSprite rows={COMPASS} />{/snippet}

	<PolicySection id="start" title="Getting started">
		<p>
			Press Start drawing on the home page to open a blank world, with or without an account. Choose the Land tool and
			draw the outline of a coast. Close the shape, and it will be filled automatically.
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

	<PolicySection id="names" title="Names and Details">
		<p>
			In Places, click a place on the map and type its name. The Outline, at the right, lists every name. Sort, in its
			header, lists them by category, by name or by distance from the middle of the view. Click a row to select its name,
			and double-click it to bring the name to the middle of the view.
		</p>
		<p>
			Every name has Details, a page beside the Outline with a description and facts such as its population or its
			ruler. The arrow at a row’s left opens them, as does <ShortcutHint binding={SHORTCUTS.details} /> for the name
			under the pointer or the one selected. Where nothing is written in them yet, a + in the arrow’s place opens them
			ready to write in. Press Edit to change the name as well, or to make a village a town or a road a trail.
		</p>
		<p>
			In a description, type @ to mention another name on the map: the mention links to that name’s Details. Write
			<code>**bold**</code>, <code>*italic*</code>, a line starting with <code>-</code> for a list and one starting with
			<code>##</code> for a heading.
		</p>
		<p>
			Add field gives names a field of the world’s own, for words or a number: for that name alone, or for every name
			like it, such as every village or every settlement.
		</p>
		<p>
			Round out, in the Outline’s header, steps through a world’s issues: unplaced names, broken links, names that do
			not fit on the map, duplicate names, large things with no name and empty Details. Next and Previous move between
			issues, and Filter shows one kind.
		</p>
		<p>Find, at <ShortcutHint binding={SHORTCUTS.find} />, finds a name and brings it into view, close enough to read.</p>
	</PolicySection>

	<PolicySection id="style" title="Style">
		<p>
			Style, in the top bar, chooses how the map is drawn: {styles}. It also chooses the typeface the names are set in,
			{typefaces}, and the parts of the sheet shown round the map: {parts}.
		</p>
	</PolicySection>

	<PolicySection id="settings" title="World settings">
		<p>
			In Terrain, World settings set the world’s {settingGroups}. Each says what it changes, and Reset puts it back to its
			default.
		</p>
	</PolicySection>

	<PolicySection id="keys" title="Keyboard shortcuts">
		<p>The editor shows this list at <ShortcutHint binding={SHORTCUTS.keys} />.</p>
		<div class="text-base"><KeyList groups={keyGroups(content)} id="help-keys" class="sm:columns-2" framed /></div>
	</PolicySection>

	<PolicySection id="export" title="Export">
		<p>
			Export image saves the map as a PNG, {sizes} wide. Export SVG saves the names, routes and marks as vectors over an
			image of the terrain.
		</p>
		<p>
			A preview shows what you will get. Choose the full map, the land or the current view, and light or dark colors.
			The full map includes the frame, the title, the compass, the scale bar and the legend where they are turned on in
			Style. The legend lists the kinds of settlement and route the map uses.
		</p>
		<p>
			The Free plan exports images up to {largestPng(TIER_ENTITLEMENTS.free)}. SVG and {largestPng(TIER_ENTITLEMENTS.supporter)} come with Supporter. Exports follow the world owner’s plan,
			whoever exports. What you may do with an export is set out in the <a href="/license">License</a>.
		</p>
		<p>
			Export backup saves the world itself as a .world file. Import on <a href={WORLDS_PATH}>Your worlds</a> opens such a
			file as a new world.
		</p>
	</PolicySection>

	<PolicySection id="sharing" title="Sharing">
		<p>
			Share, in a world’s top bar, lists its members. The owner can invite editors with a link, or invite editors and
			viewers by email. The owner can also change a member’s role or remove them.
		</p>
		<p>Everyone in a world sees each change as it is made, and where the others are pointing.</p>
		<p>
			Set Visibility to Link to let anyone with the link view the world and the descriptions of its places, even without
			an account. Set it to Gallery to list the world in the <a href="/gallery">gallery</a> as well.
		</p>
		<p>Only a world’s owner pays for a plan. Editors and viewers never do.</p>
		<p>
			History, in the top bar, lists the changes you made since opening the world. Select one to go to it. If you undo and
			then make another change, the changes you undid stay in the list as a branch. Changes other people make are listed
			with their names. For a world in your account, History also saves a version before each person’s first edit of the
			day, and lets you save a named version. Restoring a version adds it as a new change, so it can be undone.
		</p>
	</PolicySection>
</PolicyPage>
