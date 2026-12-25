<!--
	Pricing (PLAN D98, D131), drawn for R1's scope: the two tiers (D87) as cards, each with its price
	and all it holds, what cancelling does (D99), codes (D88) and the commitments of D90 answered as
	billing questions. The tier the account signed in holds, bought or given, is marked as theirs, as
	this browser last read it, so the mark stands from the first frame (D124).
-->
<script lang="ts">
	import type { Entitlements, Feature } from '#lib/account/entitlements.js';
	import { largestPng, TIER_ENTITLEMENTS } from '#lib/account/limits.js';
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
	import { START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';

	const TIERS = [
		{ id: 'free', price: '$0', per: undefined, otherwise: undefined },
		{ id: 'supporter', price: SUPPORTER_PRICE.month, per: 'a month', otherwise: `or ${SUPPORTER_PRICE.year} a year` },
	] as const;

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
			value: (held) => {
				const largest = largestPng(held);
				return largest ? `Up to ${largest}` : 'Any size';
			},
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
			a: 'No. You can start drawing without an account, and your world will be saved on your computer. Sign up to save your worlds to the cloud and share them with others.',
			link: { label: 'Sign up', href: SIGN_IN_PATH },
		},
		{
			q: 'What happens if I cancel?',
			a: `You keep Supporter until the end of your billing period, and then you move to the free plan. You keep all of your worlds and can still edit them. The free plan’s limits apply to new worlds and new editors, and you can view the last ${TIER_ENTITLEMENTS.free.historyDays} days of history.`,
		},
		{
			q: 'Do collaborators need to pay?',
			a: 'No. The people you invite can view or edit your world for free.',
		},
		{
			q: 'What is included in commercial use?',
			a: 'You can sell your maps, use them in paid work and use them to promote a business. Maps you export with Supporter keep their commercial license after you cancel.',
		},
		{
			q: 'Is tax included?',
			a: 'Yes. Prices include sales tax and VAT where applicable.',
		},
		{
			q: 'Can I get a refund?',
			a: 'Yes. You can request a full refund within 30 days of a charge.',
		},
		{
			q: 'How do I cancel?',
			a: 'You can cancel at any time under Manage billing in your account settings. Your subscription renews automatically each month or year until you cancel.',
			link: { label: 'account settings', href: ACCOUNT_PATH },
		},
		{
			q: 'Do you offer education or nonprofit discounts?',
			a: 'Yes. Teachers and nonprofits can request free access to Supporter. We don’t offer individual student discounts, but the free plan includes every tool, style and typeface.',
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
		<p class="text-fg-muted">Prices include tax, and the people you invite can view or edit for free.</p>
	</div>
	<div class="grid gap-4 font-sans md:grid-cols-2">
		{#each TIERS as tier, t (tier.id)}
			<section aria-labelledby="plan-{tier.id}" class="{PAGE_CARD} flex flex-col gap-4 p-4">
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
						<Button class="w-full max-sm:hidden" {...START_AHEAD} onclick={() => startDrawing()}>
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
			See the <a href="/license" class={TEXT_LINK}>license</a> for details on using your exported maps.
		</p>
	</div>
</SiteBand>
