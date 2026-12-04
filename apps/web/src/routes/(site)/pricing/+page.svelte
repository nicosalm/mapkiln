<!--
	Pricing (PLAN D98), drawn for R1's scope: the founder lifetime while it runs, the three tiers
	(D87), what changing tier does (D99), codes (D88) and the commitments of D90 answered as
	billing questions. Nothing is sold yet: the red notes mark the checkout and the live count.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { ownMarks } from '#lib/account/own-marks.svelte.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import FounderOffer from '#lib/billing/founder-offer.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { page } from '$app/state';

	const TIERS = [
		{ name: 'Free', price: '$0', monthly: undefined },
		{ name: 'Regular', price: '$36 a year', monthly: 'or $6 a month' },
		{ name: 'Ultimate', price: '$72 a year', monthly: 'or $12 a month' },
	] as const;

	/** What each tier holds, in the tiers' order (PLAN D87). */
	const ROWS: { feature: string; values: [string, string, string] }[] = [
		{ feature: 'Tools, styles and typefaces', values: ['All', 'All', 'All'] },
		{ feature: 'Worlds in the cloud', values: ['3', '50', '1,000'] },
		{ feature: 'Editors on each world', values: ['2', 'Up to 10', 'No limit'] },
		{ feature: 'Viewers', values: ['Any number', 'Any number', 'Any number'] },
		{ feature: 'PNG export', values: ['Up to 4K', 'Up to 8K', 'Up to 8K'] },
		{ feature: 'SVG export', values: ['No', 'Yes', 'Yes'] },
		{ feature: 'History', values: ['7 days', 'All of it', 'All of it'] },
		{ feature: 'Use of what you export', values: ['Personal', 'Personal', 'Commercial'] },
		{ feature: 'Listing in the gallery', values: ['Yes', 'Yes', 'Yes'] },
	];

	const QUESTIONS = [
		{
			q: 'Do I need an account?',
			a: 'Not to start. You can open the editor and make a world straight away, and it is kept on that computer. Sign up to keep your worlds in the cloud, open them anywhere and share them. Any worlds you made before signing up come with you.',
		},
		{
			q: 'What happens if I cancel or move to a lower plan?',
			a: 'The change takes effect when the period you paid for ends. Every world and every editor stays as it was, and all of it stays editable. Past the lower plan’s limits you can’t make a new world or invite a new editor until you are under them. History beyond the plan’s is hidden, not deleted.',
		},
		{
			q: 'Do the people I invite have to pay?',
			a: 'No. Only a world’s owner pays. Editors and viewers never do, and editing someone else’s world doesn’t count against your own limits.',
		},
		{
			q: 'What does commercial use cover?',
			a: 'You may use what you export from MapKiln in work you sell. Anything exported while you hold Ultimate stays licensed for good, even after the plan ends, unless the purchase is refunded.',
		},
		{
			q: 'Is tax included?',
			a: 'Yes. The price shown is the price you pay. Stripe sells on MapKiln’s behalf and collects sales tax and VAT where they apply.',
		},
		{
			q: 'Can I get my money back?',
			a: 'Any purchase, the founder lifetime included, is refunded if you ask within 30 days.',
		},
		{
			q: 'How do I cancel?',
			a: 'With one click in the app. A reminder comes before each yearly renewal, and a price rise never reaches a subscription while it stays active.',
		},
		{
			q: 'Is there a price for schools?',
			a: 'Teachers and nonprofits can ask for a code. Students 13 and over join their teacher’s worlds as editors for free, and younger students can use MapKiln without an account.',
		},
	];

	const H2 = 'text-3xl font-semibold tracking-tight text-balance sm:text-4xl';
	const TEXT = 'text-fg text-lg leading-relaxed text-pretty';
	const CELL = 'px-4 py-3 text-left align-top';
</script>

<svelte:head>
	<title>Pricing · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-24">
	<h1 class="text-5xl leading-none font-semibold tracking-tight sm:text-7xl">Pricing</h1>
	<p class="{TEXT} max-w-2xl">
		Every tool and style in MapKiln is free. A paid plan keeps more of your worlds in the cloud and adds larger exports, and
		Ultimate covers commercial use.
	</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-28 py-20">
	<section aria-labelledby="founder" class="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
		<div class="flex flex-col gap-5">
			<h2 id="founder" class={H2}>Founder lifetime</h2>
			<p class={TEXT}>
				Ultimate for the life of MapKiln, for $149 paid once. It is sold for three months after launch or to the first 200
				people, whichever comes first, and never again. It covers Ultimate as it grows, its limits never fall, and your
				avatar carries a founder mark.
			</p>
			<p class="text-fg-muted">Until the founder offer ends, it is the only thing for sale. Regular and Ultimate open after it.</p>
		</div>
		<div class="flex flex-col gap-3 self-center">
			<p class="text-5xl font-semibold tracking-tight">$149</p>
			<p class="text-fg-muted">paid once</p>
			<FounderOffer
				signedIn={accountSession.status === 'signed-in'}
				founder={ownMarks.value.includes('founder')}
				signInHref={signInHref(page.url)}
			/>
		</div>
	</section>

	<section aria-labelledby="plans" class="flex flex-col gap-8">
		<div class="flex flex-col gap-3">
			<h2 id="plans" class={H2}>Plans</h2>
			<p class="text-fg-muted">Only a world’s owner pays. Prices include tax, and yearly is the default.</p>
		</div>
		<div class="max-md:hidden">
			<table class="w-full border-collapse">
				<caption class="sr-only">What each plan includes</caption>
				<thead>
					<tr class="border-b">
						<th scope="col" class={CELL}><span class="sr-only">Feature</span></th>
						{#each TIERS as tier (tier.name)}
							<th scope="col" class="{CELL} w-1/4">
								<span class="block text-lg font-semibold">{tier.name}</span>
								<span class="block text-lg font-normal">{tier.price}</span>
								{#if tier.monthly}<span class="text-fg-muted block text-sm font-normal">{tier.monthly}</span>{/if}
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each ROWS as row (row.feature)}
						<tr class="border-b">
							<th scope="row" class="{CELL} font-medium">{row.feature}</th>
							{#each row.values as value, i (i)}
								<td class={CELL}>{value}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex flex-col gap-10 md:hidden">
			{#each TIERS as tier, t (tier.name)}
				<section aria-label={tier.name} class="flex flex-col gap-3">
					<div class="flex items-baseline justify-between gap-4 border-b pb-3">
						<h3 class="text-lg font-semibold">{tier.name}</h3>
						<p class="text-right">
							{tier.price}{#if tier.monthly}<span class="text-fg-muted block text-sm">{tier.monthly}</span>{/if}
						</p>
					</div>
					<dl class="flex flex-col gap-2">
						{#each ROWS as row (row.feature)}
							<div class="flex justify-between gap-4">
								<dt class="text-fg-muted">{row.feature}</dt>
								<dd class="text-right">{row.values[t]}</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/each}
		</div>
		<TodoNote>Regular and Ultimate are bought here once the founder offer ends, through Stripe’s customer portal (D87, D99).</TodoNote>
	</section>

	<section aria-labelledby="questions" class="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
		<h2 id="questions" class={H2}>Questions about billing</h2>
		<dl class="flex flex-col gap-8">
			{#each QUESTIONS as item (item.q)}
				<div class="flex flex-col gap-2">
					<dt class="text-lg font-semibold">{item.q}</dt>
					<dd class={TEXT}>{item.a}</dd>
				</div>
			{/each}
			<p class="text-fg-muted">
				The rest of what MapKiln promises about money is on the <a href="/about" class="text-fg underline underline-offset-4">About</a> page.
			</p>
			<TodoNote>Link the commercial license in plain words once /license exists (D92).</TodoNote>
		</dl>
	</section>
</div>
