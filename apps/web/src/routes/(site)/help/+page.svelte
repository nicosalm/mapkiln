<!--
	Help (PLAN D98): how a map is begun, what each tool does, names and their Details, the Style
	menu and the world's settings, the editor's keys, exporting and sharing. The stages, the tools,
	the keys, the styles, the sheet's parts and the settings' groups are read from the editor's own
	lists, so the page says what the editor does.
-->
<script lang="ts">
	import { DEFAULT_CONTENT_PACK, SETTING_GROUPS, STYLE_PACKS } from '@map/packs';
	import { TYPEFACES } from '@map/text/faces';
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
	import { START_LABELS } from '#lib/worlds/start-labels.js';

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
	/** The keys not listed with the stages and tools above. */
	const LISTED_ABOVE = ['stages', 'tools'];
	const otherKeys = keyGroups(content).filter((group) => !LISTED_ABOVE.includes(group.id));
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
			Coasts, rivers and relief will appear as you paint. Use the Relief tool to add mountains, and the rivers
			will change course around them.
		</p>
		<p>
			You can also start with a generated continent and edit any part of it. On <a href={WORLDS_PATH}>Your
			worlds</a>, click New world and choose {START_LABELS.starter}.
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
			Without an account, your worlds are saved in your browser. When you sign in, they will be added to your
			account and saved automatically.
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
		<p>In Places, click a place on the map and type its name.</p>
		<div class={TERMS}>
			<dl>
				<div class={TERM_ROW}>
					<dt class={TERM}>Outline</dt>
					<dd class="text-fg-muted">
						Lists every name by category, by name or by distance from the middle of the view. Click a name to select it, or
						double-click it to go to it on the map.
					</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>Find <ShortcutHint binding={SHORTCUTS.find} /></dt>
					<dd class="text-fg-muted">Type part of a name to go to it on the map.</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>Details <ShortcutHint binding={SHORTCUTS.details} /></dt>
					<dd class="text-fg-muted">
						Each name has a page for its description and facts, such as a town’s population or a realm’s ruler. Click the
						arrow beside the name in the Outline to open it, and click Edit to change it.
					</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>World details</dt>
					<dd class="text-fg-muted">
						Click the world’s name in the top bar to see its description, realms and facts, and click Edit to change its
						name, subtitle or description.
					</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>Descriptions</dt>
					<dd class="text-fg-muted">
						Type @ to link to another name. You can write <code>**bold**</code>, <code>*italic*</code>,
						<code>-</code> before each line of a list and <code>##</code> before a heading.
					</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>Fields</dt>
					<dd class="text-fg-muted">
						Click Add field in Details to keep a fact of your own, for one name or for every name like it, such as every
						village.
					</dd>
				</div>
				<div class={TERM_ROW}>
					<dt class={TERM}>Round out</dt>
					<dd class="text-fg-muted">
						Steps through a world’s issues, such as unplaced names, broken links, duplicate names and empty Details.
					</dd>
				</div>
			</dl>
		</div>
	</PolicySection>

	<PolicySection id="style" title="Style">
		<p>
			Style, in the top bar, chooses how the map is drawn: {styles}. It also chooses the typeface the names are set in,
			{typefaces}, and the parts of the sheet shown round the map: {parts}.
		</p>
	</PolicySection>

	<PolicySection id="settings" title="World settings">
		<p>
			In Terrain, World settings set the world’s {settingGroups}. Click Reset to restore a setting to its default.
		</p>
	</PolicySection>

	<PolicySection id="keys" title="Keyboard shortcuts">
		<p>
			The shortcuts for <a href="#start">stages</a> and <a href="#tools">tools</a> are listed with them. Press
			<ShortcutHint binding={SHORTCUTS.keys} /> in the editor to see every shortcut.
		</p>
		<div class="text-base"><KeyList groups={otherKeys} id="help-keys" class="sm:columns-2" framed /></div>
	</PolicySection>

	<PolicySection id="export" title="Export">
		<p>
			Export image saves the map as a PNG, {sizes} wide. Export SVG saves the names, routes and marks as vectors over an
			image of the terrain.
		</p>
		<p>
			A preview shows what you will get. Choose the full map, the land or the current view, and light or dark colors.
			The full map includes the frame, the title, the compass, the scale bar and the legend where they are turned on in
			Style. The legend lists the kinds of settlement, route and piece the map uses.
		</p>
		<p>
			The Free plan exports images up to {largestPng(TIER_ENTITLEMENTS.free)}. SVG and
			{largestPng(TIER_ENTITLEMENTS.supporter)} come with Supporter. Export options depend on the world owner’s
			plan. See the <a href="/license">License</a> for details on using your exported maps.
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
			Set Visibility to Public link to let anyone with the link view the world and its descriptions, even without an account.
			Set it to Gallery to list the world in the <a href="/gallery">gallery</a> as well.
		</p>
		<p>The people you invite can view or edit for free.</p>
		<p>
			History, in the top bar, lists the changes you made since opening the world. Select one to go to it. If you undo and
			then make another change, the changes you undid stay in the list as a branch. Changes other people make are listed
			with their names. For a world in your account, History also saves a version before each person’s first edit of the
			day, and lets you save a named version. Restoring a version adds it as a new change, so it can be undone.
		</p>
	</PolicySection>
</PolicyPage>
