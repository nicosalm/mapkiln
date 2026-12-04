<!--
	The bar over a signed-in page (Your worlds, Account, Admin), the editor's own: the kiln leading
	one level up, the page's name, what sits in the middle, and the page's actions with the account.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { APP_BAR } from '../../styles/surfaces';
	import AccountControl from '../account/account-control.svelte';
	import KilnMark from '../brand/kiln-mark.svelte';
	import { Button } from '../ui/button/index.js';
	import * as Tooltip from '../ui/tooltip/index.js';

	let {
		title,
		up,
		center,
		actions,
	}: {
		title: string;
		/** Where the kiln leads, one level up, and its name. */
		up: { href: string; label: string };
		center?: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<header class="{APP_BAR} sticky top-0 z-10">
	<div class="flex min-w-0 items-center gap-2">
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<Button {...props} href={up.href} variant="ghost" size="icon" aria-label={up.label} class="group/brand">
						<KilnMark class="size-5" />
					</Button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">{up.label}</Tooltip.Content>
		</Tooltip.Root>
		<h1 class="min-w-0 truncate text-sm font-semibold tracking-tight">{title}</h1>
	</div>
	<div class="flex items-center">{@render center?.()}</div>
	<div class="flex min-w-0 items-center justify-end gap-2">
		{@render actions?.()}
		<AccountControl />
	</div>
</header>
