// The app's own styles: what a slider shows of its value is CSS.
import '../../routes/layout.css';
import { WORLD_SETTINGS } from '@map/packs';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import WorldSettings from './world-settings.svelte';

function shown({ open = true } = {}): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.settingsOpen = open;
	render(WorldSettings, { editor });
	return editor;
}

const panel = () => page.getByRole('region', { name: 'World settings' });
const slider = (name: string) => page.getByRole('slider', { name, exact: true });

describe('world settings panel', () => {
	it('is not there until it is opened', async () => {
		const editor = shown({ open: false });
		await expect.element(panel()).not.toBeInTheDocument();
		editor.settingsOpen = true;
		await expect.element(panel()).toBeVisible();
	});

	// Regression: the styles that give a slider's track its size never applied, so a slider
	// was a lone thumb with nothing to say where its value lay.
	it('draws each slider as a track, filled from its start up to the thumb', async () => {
		shown();
		const rain = WORLD_SETTINGS.find((setting) => setting.id === 'weather.rain');
		if (!rain) throw new Error('the packs list a Rain setting');
		const root = slider('Rain').element().closest('[data-slot="slider"]');
		const box = (slot: string) =>
			root?.querySelector(`[data-slot="${slot}"]`)?.getBoundingClientRect();
		const track = box('slider-track');
		const range = box('slider-range');
		const thumb = box('slider-thumb');
		if (!track || !range || !thumb) throw new Error('a slider has a track, a range and a thumb');
		expect(track.height).toBeGreaterThan(0);
		expect(track.width).toBeGreaterThan(thumb.width);
		expect(range.height).toBe(track.height);
		expect(range.left).toBeCloseTo(track.left, 0);
		const share =
			(Number(slider('Rain').element().getAttribute('aria-valuenow')) - rain.min) /
			(rain.max - rain.min);
		expect(share).toBeGreaterThan(0);
		expect(range.width / track.width).toBeCloseTo(share, 1);
		// The thumb sits where the filled part ends, on the track's line.
		expect(thumb.left + thumb.width / 2).toBeCloseTo(range.right, -1);
		expect(thumb.top + thumb.height / 2).toBeCloseTo(track.top + track.height / 2, 0);
	});

	// Regression: pressed again, the unit chosen was no longer shown as chosen, and nor was the other.
	it('goes on showing the unit chosen when it is pressed again, and follows an undo', async () => {
		const editor = shown();
		const unit = (name: string) => panel().getByRole('radio', { name, exact: true });
		await unit('Kilometers').click();
		await expect.element(unit('Kilometers')).toBeChecked();
		await unit('Miles').click();
		await unit('Miles').click();
		await expect.element(unit('Miles')).toBeChecked();
		expect(editor.units).toBe('mi');
		editor.undo();
		await expect.element(unit('Kilometers')).toBeChecked();
	});

	it('lists every setting under its group, with a slider named for it', async () => {
		shown();
		await expect.element(page.getByRole('heading', { name: 'Units' })).toBeVisible();
		expect(
			page
				.getByRole('heading', { level: 3 })
				.elements()
				.map((heading) => heading.textContent?.trim()),
		).toEqual(['Units', 'Climate', 'Weather', 'Rivers', 'Mountains', 'Light']);
		const switches = WORLD_SETTINGS.filter((setting) => setting.toggle);
		for (const setting of WORLD_SETTINGS) {
			const control = setting.toggle
				? page.getByRole('switch', { name: setting.label, exact: true })
				: slider(setting.label);
			await expect.element(control).toBeInTheDocument();
		}
		expect(page.getByRole('slider').elements()).toHaveLength(
			WORLD_SETTINGS.length - switches.length,
		);
		expect(page.getByRole('switch').elements()).toHaveLength(switches.length);
	});

	it('says what a setting does in a line under it where its name does not, read out with its control', async () => {
		shown();
		for (const setting of WORLD_SETTINGS) {
			const control = setting.toggle
				? page.getByRole('switch', { name: setting.label, exact: true })
				: slider(setting.label);
			await expect.element(control).toHaveAccessibleDescription(setting.hint ?? '');
			const hint = document.getElementById(`setting-hint-${setting.id}`);
			expect(hint !== null).toBe(setting.hint !== undefined);
			if (!hint) continue;
			expect(hint.getClientRects()).toHaveLength(1);
			expect(hint.getBoundingClientRect().height).toBeLessThanOrEqual(
				Number.parseFloat(getComputedStyle(hint).lineHeight),
			);
		}
	});

	it('shows a value with its thousands grouped', async () => {
		const editor = shown();
		editor.setSetting('relief.peakHeight', 5_000);
		const row = page
			.getByRole('region', { name: 'World settings' })
			.element()
			.querySelector('[data-setting="relief.peakHeight"]');
		expect(row?.textContent).toContain('5,000 m');
	});

	it('sets a switch at the end of its label’s row, with no word for its state', async () => {
		const editor = shown();
		const seaIce = page.getByRole('switch', { name: 'Sea ice', exact: true });
		const row = seaIce.element().closest('[data-setting]');
		const label = document.getElementById('setting-label-climate.seaIce');
		if (!row || !label) throw new Error('Sea ice has a row and a label');
		const switchBox = seaIce.element().getBoundingClientRect();
		const labelBox = label.getBoundingClientRect();
		expect(switchBox.top).toBeLessThan(labelBox.bottom);
		expect(switchBox.bottom).toBeGreaterThan(labelBox.top);
		expect(switchBox.right).toBeCloseTo(row.getBoundingClientRect().right, 0);
		expect(row.textContent).not.toMatch(/\b(On|Off)\b/);
		editor.setSetting('climate.seaIce', 0);
		const reset = page.getByRole('button', { name: 'Reset Sea ice' });
		await expect.element(reset).toBeVisible();
		expect(row.textContent).not.toMatch(/\b(On|Off)\b/);
		const resetBox = reset.element().getBoundingClientRect();
		expect(resetBox.top).toBeLessThan(labelBox.bottom);
		expect(resetBox.right).toBeLessThanOrEqual(seaIce.element().getBoundingClientRect().left);
	});

	it('changes a setting from the keyboard, then offers to put it back', async () => {
		const editor = shown();
		const reset = page.getByRole('button', { name: 'Reset Rain' });
		await expect.element(reset).not.toBeInTheDocument();
		const rain = slider('Rain');
		await expect.element(rain).toHaveAttribute('aria-valuenow', '0.9');
		(rain.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => editor.settings['weather.rain']).toBe(0.99);
		await expect.element(rain).toHaveAttribute('aria-valuenow', '0.99');
		await expect.element(rain).toHaveAttribute('aria-valuetext', '1.1×');
		await reset.click();
		expect(editor.settings).toEqual({});
		await expect.element(reset).not.toBeInTheDocument();
		await expect.element(rain).toHaveAttribute('aria-valuenow', '0.9');
	});

	it('switches sea ice off and on, by click and from the keyboard, one undo step each', async () => {
		const editor = shown();
		const seaIce = page.getByRole('switch', { name: 'Sea ice', exact: true });
		await expect.element(seaIce).toBeChecked();
		await seaIce.click();
		await expect.element(seaIce).not.toBeChecked();
		expect(editor.settings['climate.seaIce']).toBe(0);
		await expect.element(page.getByRole('button', { name: 'Reset Sea ice' })).toBeVisible();
		seaIce.element().focus();
		await userEvent.keyboard(' ');
		await expect.element(seaIce).toBeChecked();
		expect(editor.settings['climate.seaIce']).toBeUndefined();
		editor.undo();
		await expect.element(seaIce).not.toBeChecked();
	});

	it('writes the world in miles or kilometers, the scale bar and the print with it, one undo step', async () => {
		const editor = shown();
		const miles = page.getByRole('radio', { name: 'Miles' });
		await expect.element(page.getByRole('radio', { name: 'Kilometers' })).toBeChecked();
		await miles.click();
		await expect.element(miles).toBeChecked();
		expect(editor.units).toBe('mi');
		expect(editor.scale.label).toMatch(/ mi$/);
		editor.undo();
		await expect.element(page.getByRole('radio', { name: 'Kilometers' })).toBeChecked();
		expect(editor.scale.label).toMatch(/ km$/);
	});

	it('follows a change made elsewhere, such as an undo', async () => {
		const editor = shown();
		editor.setSetting('light.from', 90);
		await expect.element(slider('Light direction')).toHaveAttribute('aria-valuenow', '90');
		editor.undo();
		await expect.element(slider('Light direction')).toHaveAttribute('aria-valuenow', '255');
	});

	it('closes from its own button', async () => {
		const editor = shown();
		await page.getByRole('button', { name: 'Close world settings' }).click();
		expect(editor.settingsOpen).toBe(false);
		await expect.element(panel()).not.toBeInTheDocument();
	});

	it('has no accessibility violations', async () => {
		const editor = shown();
		editor.setSetting('weather.rain', 1.5);
		await expect.element(page.getByRole('button', { name: 'Reset Rain' })).toBeVisible();
		const { violations } = await axe.run(document.body);
		expect(violations).toEqual([]);
	});
});
