<!--
	One button that turns the dark theme on or off. The page follows the system's theme until it is
	pressed. With accounts, a signed-in person chooses System, Light or Dark in the account menu
	instead, and a guest keeps this button (PLAN D54).
-->
<script lang="ts">
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { mode, toggleMode } from 'mode-watcher';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';

	const LABEL = 'Dark theme';
	const dark = $derived(mode.current === 'dark');
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={LABEL} aria-pressed={dark} onclick={toggleMode}>
				<SunIcon class="dark:hidden" />
				<MoonIcon class="hidden dark:block" />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content>{LABEL}</Tooltip.Content>
</Tooltip.Root>
