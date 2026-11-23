<script lang="ts">
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';

	type ModeChoice = 'light' | 'dark' | 'system';

	const choices: { value: ModeChoice; label: string; icon: typeof SunIcon }[] = [
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
		{ value: 'system', label: 'System', icon: MonitorIcon },
	];

	const label = 'Theme';

	function isModeChoice(value: string): value is ModeChoice {
		return choices.some((choice) => choice.value === value);
	}

	function choose(value: string) {
		if (isModeChoice(value)) setMode(value);
	}
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props: tooltipProps })}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger {...tooltipProps}>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon" aria-label={label}>
							<SunIcon class="dark:hidden" />
							<MoonIcon class="hidden dark:block" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end">
					<DropdownMenu.RadioGroup value={userPrefersMode.current} onValueChange={choose}>
						{#each choices as choice (choice.value)}
							<DropdownMenu.RadioItem value={choice.value} closeOnSelect>
								<choice.icon />
								{choice.label}
							</DropdownMenu.RadioItem>
						{/each}
					</DropdownMenu.RadioGroup>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content>{label}</Tooltip.Content>
</Tooltip.Root>
