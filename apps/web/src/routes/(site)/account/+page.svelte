<!--
	Account settings (PLAN D98), drawn for R1's scope from the mock account: the profile and photo
	(D54), the marks (D91) and karma (D86), sign-in methods and two-factor (D53), billing and codes
	(D87, D88), and export everything and delete account (D38). A mock until accounts exist (M5):
	every section is outlined in red and nothing on it saves.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { joinedLabel, MARK_LABELS, MOCK_ACCOUNT, shownMark } from '#lib/account/mock-account.js';
	import Avatar from '#lib/components/account/avatar.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';

	const account = MOCK_ACCOUNT;

	/** D53's ways in, as a person who signed up with Google and added a passkey would see them. */
	const SIGN_IN = [
		{ name: 'Google', state: 'Connected, last used', action: 'Disconnect' },
		{ name: 'GitHub', state: 'Not connected', action: 'Connect' },
		{ name: 'Email code', state: 'you@example.com', action: 'Change email' },
		{ name: 'Passkey', state: 'This Mac, added in December', action: 'Remove' },
	];

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = `grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16 ${TODO_FRAME}`;
	const ROW = 'flex flex-wrap items-center justify-between gap-x-6 gap-y-2';
</script>

<svelte:head>
	<title>Account · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-20">
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Account</h1>
	<TodoNote>Mock: accounts, sign-in and billing arrive in M5 and M6b. Nothing on this page saves.</TodoNote>
</section>

{#if account}
	<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
		<section aria-labelledby="profile" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="profile" class={H2}>Profile</h2>
				<p class="text-fg-muted">Your name and photo show on your worlds, in the gallery and to the people you edit with.</p>
			</div>
			<div class="flex flex-col gap-6">
				<div class="flex items-center gap-5">
					<Avatar photo={account.photo} name={account.name} mark={shownMark(account.marks)} size="lg" />
					<div class="flex flex-col gap-2">
						<Button variant="outline">Change photo</Button>
						<p class="text-fg-muted text-sm">Your sign-in provider's photo, unless you choose another.</p>
					</div>
				</div>
				<div class="flex max-w-md flex-col gap-2">
					<label for="display-name" class="font-medium">Display name</label>
					<Input id="display-name" value={account.name} readonly />
					<span class="text-fg-muted text-sm">Names that imitate MapKiln staff can't be used.</span>
				</div>
				<div class="{ROW} max-w-md">
					<span>Show my initials instead of a photo</span>
					<Switch aria-label="Show my initials instead of a photo" />
				</div>
			</div>
		</section>

		<section aria-labelledby="marks" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="marks" class={H2}>Marks, karma and age</h2>
				<p class="text-fg-muted">Your avatar shows one mark, staff before founder. Karma is the votes on the worlds you list in the gallery.</p>
			</div>
			<div class="flex flex-col gap-6">
				<div class="flex flex-wrap gap-8">
					{#each account.marks as mark (mark)}
						<div class="flex items-center gap-3">
							<Avatar photo={account.photo} name={account.name} {mark} size="md" />
							<div class="flex flex-col">
								<span class="font-medium">{MARK_LABELS[mark]}</span>
								<span class="text-fg-muted text-sm">
									{mark === 'staff' ? 'From the admins’ config, never set by hand' : 'Holds the founder lifetime'}
								</span>
							</div>
						</div>
					{/each}
				</div>
				<div class="flex flex-wrap items-baseline gap-x-10 gap-y-2">
					<p><span class="text-3xl font-semibold">{account.karma}</span> <span class="text-fg-muted">karma</span></p>
					<p class="text-fg-muted">{joinedLabel(account.createdAt)}</p>
				</div>
				<TodoNote>The marks' look is Nico's pick of renders, made in M6b (D91). These are stand-ins.</TodoNote>
			</div>
		</section>

		<section aria-labelledby="sign-in" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="sign-in" class={H2}>Signing in</h2>
				<p class="text-fg-muted">The ways you can sign in. This browser remembers the one you used last.</p>
			</div>
			<div class="flex flex-col gap-5">
				{#each SIGN_IN as method (method.name)}
					<div class={ROW}>
						<div class="flex flex-col">
							<span class="font-medium">{method.name}</span>
							<span class="text-fg-muted text-sm">{method.state}</span>
						</div>
						<Button variant="outline" size="sm">{method.action}</Button>
					</div>
				{/each}
				<div class="{ROW} border-t pt-5">
					<div class="flex flex-col">
						<span class="font-medium">Two-factor authentication</span>
						<span class="text-fg-muted text-sm">A code from an authenticator app each time you sign in.</span>
					</div>
					<Button variant="outline" size="sm">Turn on</Button>
				</div>
			</div>
		</section>

		<section aria-labelledby="billing" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="billing" class={H2}>Plan and billing</h2>
				<p class="text-fg-muted">Payments go through Stripe. Cancelling or changing plan is one click.</p>
			</div>
			<div class="flex flex-col gap-6">
				<div class={ROW}>
					<div class="flex flex-col">
						<span class="font-medium">Founder lifetime</span>
						<span class="text-fg-muted text-sm">Ultimate for the life of MapKiln. Paid once, $149.</span>
					</div>
					<Button variant="outline" size="sm">Receipts</Button>
				</div>
				<div class="flex max-w-md flex-col gap-2">
					<label for="redeem-code" class="font-medium">Redeem a code</label>
					<div class="flex gap-2">
						<Input id="redeem-code" placeholder="Code" readonly />
						<Button variant="outline">Redeem</Button>
					</div>
					<span class="text-fg-muted text-sm">A code gives a plan for a time, or a discount at checkout.</span>
				</div>
			</div>
		</section>

		<section aria-labelledby="data" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="data" class={H2}>Your data</h2>
				<p class="text-fg-muted">Everything you make is yours to take with you.</p>
			</div>
			<div class="flex flex-col gap-5">
				<div class={ROW}>
					<div class="flex flex-col">
						<span class="font-medium">Export everything</span>
						<span class="text-fg-muted text-sm">Every world you own as a .world file, and your account's details.</span>
					</div>
					<Button variant="outline" size="sm">Export</Button>
				</div>
				<div class="{ROW} border-t pt-5">
					<div class="flex flex-col">
						<span class="font-medium">Delete account</span>
						<span class="text-fg-muted text-sm">Your worlds are deleted after you're offered an export. Worlds others own stay theirs.</span>
					</div>
					<Button variant="destructive" size="sm">Delete account</Button>
				</div>
			</div>
		</section>
	</div>
{:else}
	<div class="{SITE_COLUMN} py-12">
		<p class="text-fg-muted">You are seeing the site as a guest: set `MOCK_ACCOUNT` to see this page.</p>
	</div>
{/if}
