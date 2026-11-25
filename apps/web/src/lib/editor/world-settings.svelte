<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { SETTING_GROUPS, type WorldSetting } from '@map/packs';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Slider } from '#lib/components/ui/slider/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import type { Editor, SettingState } from './editor.svelte';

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

	function formatted({ step, suffix = '', toggle, max }: WorldSetting, value: number): string {
		if (toggle) return value >= max ? 'On' : 'Off';
		const decimals = Math.max(0, -Math.floor(Math.log10(step)));
		return `${value.toFixed(decimals)}${suffix}`;
	}
</script>

{#if editor.settingsOpen}
	<section
		aria-label="World settings"
		class="bg-surface-raised absolute top-3 right-3 bottom-16 flex w-72 flex-col overflow-hidden rounded-lg border shadow-md"
	>
		<div class="flex items-center justify-between border-b py-1 pr-1 pl-3">
			<h2 class="text-sm font-semibold">World settings</h2>
			<Button variant="ghost" size="icon" aria-label="Close world settings" onclick={() => (editor.settingsOpen = false)}>
				<XIcon />
			</Button>
		</div>
		<div class="flex flex-col gap-5 overflow-y-auto p-3">
			{#each SETTING_GROUPS as group (group.id)}
				<section aria-labelledby={`settings-${group.id}`} class="flex flex-col gap-3">
					<h3 id={`settings-${group.id}`} class="text-fg-muted text-xs font-semibold tracking-wide uppercase">
						{group.label}
					</h3>
					{#each editor.settingStates.filter((state) => state.setting.group === group.id) as state (state.setting.id)}
						{@const { setting } = state}
						<div class="flex flex-col gap-1.5" data-setting={setting.id}>
							<div class="flex items-baseline justify-between gap-2">
								<span id={`setting-label-${setting.id}`} class="text-sm">{setting.label}</span>
								<span class="text-fg-muted text-xs tabular-nums">{formatted(setting, shown(state))}</span>
							</div>
							<div class="flex h-6 items-center gap-2">
								{#if setting.toggle}
									<Switch
										checked={state.value >= setting.max}
										aria-labelledby={`setting-label-${setting.id}`}
										aria-describedby={`setting-hint-${setting.id}`}
										onCheckedChange={(checked: boolean) =>
											editor.setSetting(setting.id, checked ? setting.max : setting.min)}
									/>
									<span class="flex-1"></span>
								{:else}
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
								{/if}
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
							</div>
							<p id={`setting-hint-${setting.id}`} class="text-fg-muted text-xs">{setting.hint}</p>
						</div>
					{/each}
				</section>
			{/each}
		</div>
	</section>
{/if}
