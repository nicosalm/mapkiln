<!--
	Pricing (PLAN D98, D131), drawn for R1's scope: the two tiers (D87) as cards, each with its price
	and all it holds, what cancelling does (D99), codes (D88) and the commitments of D90 answered as
	billing questions. The tier the account signed in holds, bought or given, is marked as theirs, as
	this browser last read it, so the mark stands from the first frame (D124).
-->
<script lang="ts">
	import type { Entitlements, Feature } from '#lib/account/entitlements.js';
	import { TIER_ENTITLEMENTS } from '#lib/account/limits.js';
	import { keptTier, readTier, TIER_LABELS, type Tier } from '#lib/account/plan.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { SIGN_IN_PATH } from '#lib/account/sign-in.js';
	import { SUPPORTER_PRICE } from '#lib/billing/prices.js';
	import SubscribeButtons from '#lib/billing/subscribe-buttons.svelte';
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { DRAGON } from '#lib/components/brand/scenes/dragon.js';
	import Busy from '#lib/components/busy.svelte';
	import QuestionList from '#lib/components/site/question-list.svelte';
	import { ACCOUNT_PATH, PRICING_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import SiteBand from '#lib/components/site/site-band.svelte';
	import SiteHead from '#lib/components/site/site-head.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { BELOW_BAR_SCROLL, PAGE_CARD, PRICE_PANEL, TAG } from '#lib/styles/surfaces.js';
	import { SITE_HEADING as H2, TEXT_LINK } from '#lib/styles/type.js';
	import { supabase } from '#lib/supabase/client.js';
	import { startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';

	const TIERS = [
		{ id: 'free', price: '$0', per: undefined, otherwise: undefined },
		{ id: 'supporter', price: SUPPORTER_PRICE.month, per: 'a month', otherwise: `or ${SUPPORTER_PRICE.year} a year` },
	] as const;

	/** Pixels in a K, as an export's size is sold. */
	const PX_PER_K = 1024;
	const HELD = [TIER_ENTITLEMENTS.free, TIER_ENTITLEMENTS.supporter] as const;
	const has = (held: Entitlements, feature: Feature) => held.features.includes(feature);
	const count = (most: number | null) => (most === null ? 'Any number' : String(most));

	/** What each tier holds, in the tiers' order (PLAN D87). */
	const ROWS: { feature: string; value: (held: Entitlements) => string }[] = [
		{ feature: 'Tools, styles and typefaces', value: () => 'All' },
		{ feature: 'Worlds in the cloud', value: (held) => count(held.maxWorlds) },
		{ feature: 'Editors on each world', value: (held) => count(held.maxEditors) },
		{ feature: 'Viewers', value: () => 'Any number' },
		{
			feature: 'PNG export',
			value: (held) => (held.exportPngPx === null ? 'Any size' : `Up to ${held.exportPngPx / PX_PER_K}K`),
		},
		{ feature: 'SVG export', value: (held) => (has(held, 'exportSvg') ? 'Yes' : 'No') },
		{
			feature: 'History',
			value: (held) => (held.historyDays === null ? 'All of it' : `${held.historyDays} days`),
		},
		{
			feature: 'Use of what you export',
			value: (held) => (has(held, 'commercialUse') ? 'Personal and commercial' : 'Personal'),
		},
		{ feature: 'Listing in the gallery', value: () => 'Yes' },
	];

	const QUESTIONS = [
		{
			q: 'Do I need an account?',
			a: 'Not to start. You can open the editor and make a world straight away, and it is kept on that computer. Sign up to keep your worlds in the cloud, open them anywhere and share them. Worlds you made before signing up come with you.',
			link: { label: 'Sign up', href: SIGN_IN_PATH },
		},
		{
			q: 'What happens if I cancel?',
			a: `Supporter runs until the end of the period you paid for. Your worlds stay, and stay editable. Past the free plan’s limits you can’t make a new world or invite a new editor until you are under them, and history older than ${TIER_ENTITLEMENTS.free.historyDays} days is hidden.`,
		},
		{
			q: 'Do the people I invite have to pay?',
			a: 'No. Only a world’s owner pays.',
		},
		{
			q: 'What does commercial use cover?',
			a: 'Selling what you export or work that includes it, using it in work you are paid for, and using it to promote a business. What you export while you hold Supporter keeps its commercial license after the plan ends, unless that charge is refunded.',
		},
		{
			q: 'Is tax included?',
			a: 'Yes. The price shown is the price you pay. Stripe sells Supporter as the merchant of record and collects sales tax or VAT where it applies.',
		},
		{
			q: 'Can I get my money back?',
			a: 'Yes. A charge is refunded in full if you ask within 30 days of it.',
		},
		{
			q: 'How do I cancel?',
			a: 'In Manage billing, in account settings. Supporter renews each month or year until you cancel it.',
			link: { label: 'account settings', href: ACCOUNT_PATH },
		},
		{
			q: 'Is there a price for schools?',
			a: 'Teachers and nonprofits can ask for a code. Students 13 and over join their teacher’s worlds as editors for free, and younger students can use MapKiln without an account.',
		},
	];

	let ownTier = $state<Tier | undefined>(undefined);

	$effect(() => {
		const client = supabase();
		const accountId = accountSession.account?.id;
		ownTier = accountId === undefined ? undefined : keptTier(accountId);
		if (!client || accountId === undefined) return;
		void readTier(client, accountId).then(
			(tier) => {
				if (accountSession.account?.id === accountId) ownTier = tier;
			},
			() => undefined,
		);
	});
</script>

<svelte:head>
	<title>{pageTitle(PRICING_PATH)}</title>
</svelte:head>

<SiteHead title="Pricing" summary={PUBLIC_PAGE_WORDS[PRICING_PATH].summary}>
	{#snippet scene()}<InkSprite rows={DRAGON} />{/snippet}
</SiteHead>

<SiteBand labelledBy="plans" class="flex flex-col gap-5 py-10">
	<div class="flex flex-col gap-2">
		<h2 id="plans" class="{H2} {BELOW_BAR_SCROLL}">Plans</h2>
		<p class="text-fg-muted">Prices include tax. Editors and viewers of your worlds never pay.</p>
	</div>
	<div class="grid gap-4 font-sans md:grid-cols-2">
		{#each TIERS as tier, t (tier.id)}
			<section aria-labelledby="plan-{tier.id}" class="{PAGE_CARD} flex flex-col gap-4 p-5">
				<div class="flex items-center gap-3">
					<h3 id="plan-{tier.id}" class="text-lg font-semibold">{TIER_LABELS[tier.id]}</h3>
					{#if ownTier === tier.id}<span class={TAG}>Your plan</span>{/if}
				</div>
				<!-- Side by side, the prices stand level, whichever has a second line. -->
				<div class="{PRICE_PANEL} max-md:justify-center">
					<p><span class="text-3xl font-semibold tracking-tight">{tier.price}</span>{#if tier.per}{' '}<span class="text-fg-muted">{tier.per}</span>{/if}</p>
					{#if tier.otherwise}<p class="text-fg-muted text-sm">{tier.otherwise}</p>{/if}
				</div>
				<dl class="flex flex-col text-sm">
					{#each ROWS as row (row.feature)}
						<div class="flex justify-between gap-4 border-b py-1.5 last:border-b-0">
							<dt class="text-fg-muted">{row.feature}</dt>
							<dd class="text-right font-medium">{row.value(HELD[t])}</dd>
						</div>
					{/each}
				</dl>
				<div class="mt-auto">
					{#if tier.id === 'free'}
						<!-- A phone views worlds and buys Supporter, but starts no world (PLAN D94): there the free plan is signed up for. -->
						<Button class="w-full max-sm:hidden" onclick={() => startDrawing()}>
							{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
						</Button>
						{#if !accountSession.account && !accountSession.remembered}
							<Button href={SIGN_IN_PATH} class="w-full sm:hidden">Sign up</Button>
						{/if}
					{:else}
						<SubscribeButtons client={supabase()} />
					{/if}
				</div>
			</section>
		{/each}
	</div>
</SiteBand>

<SiteBand tone="raised" labelledBy="questions" class="grid gap-6 py-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12">
	<h2 id="questions" class={H2}>Questions about billing</h2>
	<div class="flex flex-col gap-6">
		<QuestionList items={QUESTIONS} />
		<p class="text-fg-muted">
			The <a href="/license" class={TEXT_LINK}>license</a> says what you may do with what you export.
		</p>
	</div>
</SiteBand>
