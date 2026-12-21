<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { SETTING_GROUPS } from '@map/packs';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Slider } from '#lib/components/ui/slider/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { cn } from '#lib/utils.js';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import type { Editor, SettingState } from './editor.svelte';
	import type { DistanceUnits } from './scale';
	import { settingReadout } from './setting-readout';

	const UNITS: { id: DistanceUnits; label: string }[] = [
		{ id: 'km', label: 'Kilometers' },
		{ id: 'mi', label: 'Miles' },
	];

	let { editor }: { editor: Editor } = $props();

	/**
	 * The value under a slider while it is dragged, and the setting's value when the drag
	 * began. The map changes once, when the slider is released.
	 */
	let dragged = $state.raw<{ id: string; value: number; from: number }>();

	/** What a setting's slider shows: the dragged value, unless the setting changed under it. */
	function shown(state: SettingState): number {
		const dragging = dragged?.id === state.setting.id && dragged.from === state.value;
		return dragging && dragged ? dragged.value : state.value;
	}
</script>

{#if editor.settingsOpen}
	<section
		aria-label="World settings"
		class="{PANEL} {PANEL_DOCK}"
	>
		<div class={PANEL_HEADER}>
			<h2 class={PANEL_TITLE}>World settings</h2>
			<Button variant="ghost" size="icon" aria-label="Close world settings" onclick={() => (editor.settingsOpen = false)}>
				<XIcon />
			</Button>
		</div>
		<div class={cn(PANEL_BODY, 'gap-8')}>
			<section aria-labelledby="settings-units" class="flex flex-col gap-3">
				<h3 id="settings-units" class="text-fg-muted {EYEBROW}">Units</h3>
				<div class="flex flex-col gap-1">
					<ToggleGroup.Root
						type="single"
						value={editor.units}
						onValueChange={(value) => {
							const units = UNITS.find((option) => option.id === value);
							if (units) editor.setUnits(units.id);
						}}
						variant="outline"
						aria-label="Units"
						aria-describedby="settings-units-hint"
						class="self-start font-sans"
					>
						{#each UNITS as option (option.id)}
							<ToggleGroup.Item value={option.id}>{option.label}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
					<p id="settings-units-hint" class="text-fg-muted text-xs">Units for the scale bar, measurements and printed maps.</p>
				</div>
			</section>
			{#each SETTING_GROUPS as group (group.id)}
				<section aria-labelledby={`settings-${group.id}`} class="flex flex-col gap-3">
					<h3 id={`settings-${group.id}`} class="text-fg-muted {EYEBROW}">
						{group.label}
					</h3>
					<div class="flex flex-col gap-5">
						{#each editor.settingStates.filter((state) => state.setting.group === group.id) as state (state.setting.id)}
							{@const { setting } = state}
							{#snippet reset()}
								{#if state.own}
									<Button
										variant="ghost"
										size="sm"
										class="h-6 px-2 text-xs"
										aria-label={`Reset ${setting.label}`}
										onclick={() => editor.resetSetting(setting.id)}
									>
										Reset
									</Button>
								{/if}
							{/snippet}
							<div class="flex flex-col gap-1" data-setting={setting.id}>
								{#if setting.toggle}
									<div class="flex h-6 items-center gap-2">
										<span id={`setting-label-${setting.id}`} class="flex-1 text-sm">{setting.label}</span>
										{@render reset()}
										<Switch
											checked={state.value >= setting.max}
											aria-labelledby={`setting-label-${setting.id}`}
											aria-describedby={`setting-hint-${setting.id}`}
											onCheckedChange={(checked: boolean) =>
												editor.setSetting(setting.id, checked ? setting.max : setting.min)}
										/>
									</div>
								{:else}
									<!-- Reset stands on the label's line, before the value, as it does beside a switch. -->
									<div class="flex h-6 items-center gap-2">
										<span class="flex-1 text-sm">{setting.label}</span>
										{@render reset()}
										<span class="text-fg-muted font-mono text-xs tabular-nums">{settingReadout(setting, shown(state))}</span>
									</div>
									<div class="flex h-6 items-center gap-2">
										<Slider
											type="single"
											value={shown(state)}
											min={setting.min}
											max={setting.max}
											step={setting.step}
											thumbLabel={setting.label}
											thumbDescribedBy={`setting-hint-${setting.id}`}
											onValueChange={(value: number) => (dragged = { id: setting.id, value, from: state.value })}
											onValueCommit={(value: number) => {
												dragged = undefined;
												editor.setSetting(setting.id, value);
											}}
										/>
									</div>
								{/if}
								<p id={`setting-hint-${setting.id}`} class="text-fg-muted text-xs">{setting.hint}</p>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	</section>
{/if}
