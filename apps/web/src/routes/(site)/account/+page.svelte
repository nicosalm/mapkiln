<!--
	Account settings (PLAN D98). Real: the profile (D54), the ways to sign in, passkeys among them,
	two-factor (D53), and export and delete (D38). Still drawn for R1's scope and outlined in red,
	saving nothing: the marks and karma (D86, D91), and plan and billing (D87, D88).
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { deleteAccount, downloadAccountArchive } from '#lib/account/export-account.js';
	import { DISPLAY_NAME_MAX_LENGTH } from '#lib/account/limits.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { AccountSettings, INITIALS } from '#lib/account/settings.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import AvatarPicker from '#lib/components/account/avatar-picker.svelte';
	import SignInWayIcon from '#lib/components/account/sign-in-way-icon.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { notify } from '#lib/notify.js';
	import { supabase } from '#lib/supabase/client.js';
	import { signedIn } from '#lib/worlds/cloud.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', email: 'Code by email' };
	/** Marks the way the session in this browser was signed in. */
	const SIGNED_IN_HERE = 'Signed in here';
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
	const DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
	const MOCK_SECTION = `${SECTION} ${TODO_FRAME}`;
	const ROW = 'flex flex-wrap items-center justify-between gap-x-6 gap-y-2';

	let settings = $state<AccountSettings | undefined>(undefined);
	let displayName = $state('');
	let twoFactorCode = $state('');
	let exporting = $state(false);
	let confirmingDelete = $state(false);
	let deleting = $state(false);

	$effect(() => {
		if (accountSession.status === 'guest') void goto(signInHref(page.url), { replaceState: true });
	});

	$effect(() => {
		const client = supabase();
		const account = accountSession.account;
		if (!client || !account || settings) return;
		settings = new AccountSettings(client, account.id, () => accountSession.refresh());
		displayName = account.displayName ?? '';
		void settings.load();
	});

	async function exportEverything() {
		exporting = true;
		try {
			const signedInTo = await signedIn();
			if (!signedInTo) return;
			await downloadAccountArchive(signedInTo.cloud, signedInTo.account);
		} catch {
			notify.error('The export did not finish. Try again.');
		} finally {
			exporting = false;
		}
	}

	async function deleteEverything() {
		deleting = true;
		try {
			const signedInTo = await signedIn();
			if (!signedInTo) return;
			await deleteAccount(signedInTo.cloud);
			confirmingDelete = false;
			notify.success('Your account is deleted.');
			await goto('/', { replaceState: true });
		} catch {
			notify.error('Your account was not deleted. Try again.');
		} finally {
			deleting = false;
		}
	}

	const nameChanged = $derived(displayName.trim() !== (accountSession.account?.displayName ?? ''));
</script>

<svelte:head>
	<title>Account · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-20">
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Account</h1>
</section>

{#if accountSession.status === 'unavailable'}
	<div class="{SITE_COLUMN} py-12">
		<p class="text-fg-muted">This copy of {SITE.name} has no accounts. Worlds stay in this browser.</p>
	</div>
{:else if accountSession.account && settings}
	{@const account = accountSession.account}
	<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
		<section aria-labelledby="profile" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="profile" class={H2}>Profile</h2>
				<p class="text-fg-muted">Your name and photo show to the people you edit with.</p>
			</div>
			<div class="flex flex-col gap-6">
				<AvatarPicker
					name={account.name}
					photos={settings.photos}
					chosen={account.avatarHidden ? INITIALS : (account.avatarSource ?? INITIALS)}
					busy={settings.busy}
					onchoose={(source) => void settings?.chooseAvatar(source)}
				/>
				<form
					class="flex max-w-md flex-col gap-2"
					onsubmit={(event) => {
						event.preventDefault();
						void settings?.saveName(displayName);
					}}
				>
					<label for="display-name" class="font-medium">Display name</label>
					<div class="flex gap-2">
						<Input id="display-name" bind:value={displayName} maxlength={DISPLAY_NAME_MAX_LENGTH} placeholder={account.email} autocomplete="name" />
						<Button type="submit" variant="outline" disabled={!nameChanged || settings.busy}>Save</Button>
					</div>
					<span class="text-fg-muted text-sm">Left empty, your email stands in for it.</span>
				</form>
			</div>
		</section>

		<section aria-labelledby="signing-in" class={SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="signing-in" class={H2}>Signing in</h2>
				<p class="text-fg-muted">The ways you can sign in. Signing in with another way that uses the same email reaches this account too.</p>
			</div>
			<div class="flex flex-col gap-5">
				{#each settings.identities as identity (identity.provider)}
					<div class={ROW}>
						<div class="flex items-center gap-3">
							<SignInWayIcon way={identity.provider} />
							<div class="flex flex-col">
								<span class="font-medium">{PROVIDER_NAMES[identity.provider] ?? identity.provider}</span>
								{#if identity.email}<span class="text-fg-muted text-sm">{identity.email}</span>{/if}
							</div>
						</div>
						{#if settings.current?.kind === 'identity' && settings.current.provider === identity.provider}
							<span class={TAG}>{SIGNED_IN_HERE}</span>
						{/if}
					</div>
				{/each}
				<div class="flex flex-col gap-3 border-t pt-5">
					<div class={ROW}>
						<div class="flex items-center gap-3">
							<SignInWayIcon way="passkey" />
							<div class="flex flex-col">
								<span class="font-medium">Passkeys</span>
								<span class="text-fg-muted text-sm">Sign in with this device's fingerprint, face or screen lock.</span>
							</div>
						</div>
						<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.addPasskey()}>Add a passkey</Button>
					</div>
					{#each settings.passkeys as passkey (passkey.id)}
						<div class="{ROW} pl-8">
							<div class="flex flex-col">
								<span>{passkey.friendly_name ?? 'Passkey'}</span>
								<span class="text-fg-muted text-sm">
									Added {DATE.format(new Date(passkey.created_at))}{#if passkey.last_used_at}, last used {DATE.format(new Date(passkey.last_used_at))}{/if}
								</span>
							</div>
							<div class="flex items-center gap-2">
								{#if settings.current?.kind === 'passkey' && settings.current.passkeyId === passkey.id}
									<span class={TAG}>{SIGNED_IN_HERE}</span>
								{/if}
								<Button variant="ghost" size="sm" disabled={settings.busy} onclick={() => void settings?.removePasskey(passkey.id)}>Remove</Button>
							</div>
						</div>
					{/each}
				</div>
				<div class="flex flex-col gap-4 border-t pt-5">
					<div class={ROW}>
						<div class="flex flex-col">
							<span class="font-medium">Two-factor authentication</span>
							<span class="text-fg-muted text-sm">
								{settings.twoFactorId ? 'On: signing in also asks for a code from your authenticator app.' : 'A code from an authenticator app each time you sign in.'}
							</span>
						</div>
						{#if settings.twoFactorId}
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.turnOffTwoFactor()}>Turn off</Button>
						{:else if !settings.enrollment}
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.startTwoFactor()}>Turn on</Button>
						{/if}
					</div>
					{#if settings.enrollment}
						{@const enrollment = settings.enrollment}
						<form
							class="flex flex-col gap-3"
							onsubmit={(event) => {
								event.preventDefault();
								void settings?.confirmTwoFactor(twoFactorCode);
							}}
						>
							<p class="text-sm">Scan this with your authenticator app, or enter the key below in it, then enter the code it shows.</p>
							<img src={enrollment.qrCode} alt="QR code to add MapKiln to an authenticator app" class="size-40 rounded-md bg-white p-2" />
							<div class="flex max-w-md flex-col gap-1.5">
								<label for="two-factor-key" class="text-sm font-medium">Key</label>
								<Input id="two-factor-key" value={enrollment.secret} readonly class="font-mono" onfocus={(event) => event.currentTarget.select()} />
							</div>
							<div class="flex max-w-md flex-col gap-1.5">
								<label for="two-factor-code" class="text-sm font-medium">Code from your app</label>
								<div class="flex gap-2">
									<Input id="two-factor-code" bind:value={twoFactorCode} inputmode="numeric" autocomplete="one-time-code" required />
									<Button type="submit" disabled={settings.busy}>Turn on</Button>
									<Button type="button" variant="ghost" onclick={() => void settings?.cancelTwoFactor()}>Cancel</Button>
								</div>
							</div>
						</form>
					{/if}
				</div>
				{#if settings.error}<p role="alert" class="text-danger-text text-sm">{settings.error}</p>{/if}
			</div>
		</section>

		<section aria-labelledby="marks" class={MOCK_SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="marks" class={H2}>Marks, karma and age</h2>
				<p class="text-fg-muted">Your avatar shows one mark, staff before founder. Karma is the votes on the worlds you list in the gallery.</p>
			</div>
			<TodoNote>Marks and karma arrive with the gallery (M6b, D86, D91).</TodoNote>
		</section>

		<section aria-labelledby="billing" class={MOCK_SECTION}>
			<div class="flex flex-col gap-2">
				<h2 id="billing" class={H2}>Plan and billing</h2>
				<p class="text-fg-muted">Payments go through Stripe. Cancelling or changing plan is one click.</p>
			</div>
			<TodoNote>The founder lifetime, receipts and codes arrive in M6b (D87, D88).</TodoNote>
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
						<span class="text-fg-muted text-sm">Every world you own as a .world file, and your account's details, in one zip.</span>
					</div>
					<Button variant="outline" size="sm" disabled={exporting} onclick={() => void exportEverything()}>
						{exporting ? 'Exporting…' : 'Export'}
					</Button>
				</div>
				<div class="{ROW} border-t pt-5">
					<div class="flex flex-col">
						<span class="font-medium">Delete account</span>
						<span class="text-fg-muted text-sm">Deletes the worlds you own and your account for good. Worlds others own stay theirs.</span>
					</div>
					<Button variant="destructive" size="sm" onclick={() => (confirmingDelete = true)}>Delete account</Button>
				</div>
			</div>
		</section>
	</div>
{/if}

<AlertDialog.Root open={confirmingDelete} onOpenChange={(open) => {
	if (!deleting) confirmingDelete = open;
}}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete your account?</AlertDialog.Title>
			<AlertDialog.Description>
				The worlds you own are deleted for everyone, those in the trash included, and you leave the worlds others shared with you. This cannot be undone. Export everything first to keep your worlds as files.
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={deleting}>Cancel</AlertDialog.Cancel>
			<Button variant="outline" disabled={exporting || deleting} onclick={() => void exportEverything()}>
				{exporting ? 'Exporting…' : 'Export first'}
			</Button>
			<Button variant="destructive" disabled={exporting || deleting} onclick={() => void deleteEverything()}>
				{deleting ? 'Deleting…' : 'Delete account'}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
