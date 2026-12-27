import { atlasStyle, DEFAULT_STYLE, inkStyle, parchmentStyle, type StylePack } from '@map/packs';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { WHEEL_ZOOM_SENSITIVITY, ZOOM_STEP } from '../../../lib/editor/config';
import { makeWorld } from '../../../lib/testing/new-world';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;
const SLIDER_DRAG_PX = 40;
const SLIDER_DRAG_STEPS = 4;
/** Open sea is sampled this far in from the canvas's top right corner, clear of every panel. */
const SEA_INSET_PX = 40;
/** Screens round a color a little differently: a channel may be this far off, of 255. */
const COLOR_TOLERANCE = 3;
/** The most a color's channel holds. */
const CHANNEL_MAX = 255;
/** Ground without color has its red, green and blue within this of each other, of 255. */
const NEUTRAL_WITHIN = 12;
type Scheme = 'light' | 'dark';
/** The icon set draws inside a margin of two of its 24 units: an icon's box is that much larger than its ink. */
const ICON_MARGIN_SHARE = 2 / 24;

/** Long enough for the view to have rested and been kept. */
const VIEW_RESTS_MS = 600;
/** A starter continent is a mainland, water in it, islands, relief and cover: more strokes than this. */
const STARTER_STROKES_AT_LEAST = 15;

async function newWorld(page: Page) {
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
	await expect(
		page.getByRole('application', { name: 'Map canvas' }).locator('canvas'),
	).toBeVisible();
}

/** Paints a closed loop round a point of the page with the brush in hand. */
async function drawLoopAt(page: Page, cx: number, cy: number, radiusPx: number) {
	await page.mouse.move(cx + radiusPx, cy);
	await page.mouse.down();
	for (let i = 1; i <= STROKE_STEPS; i++) {
		const angle = (i / STROKE_STEPS) * Math.PI * 2;
		await page.mouse.move(cx + Math.cos(angle) * radiusPx, cy + Math.sin(angle) * radiusPx);
	}
	await page.mouse.up();
}

async function drawLoop(page: Page) {
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	await drawLoopAt(page, box.x + box.width / 2, box.y + box.height / 2, STROKE_RADIUS_PX);
}

/** Every change to the world is one revision. */
async function revision(canvas: Locator): Promise<number> {
	return Number(await canvas.getAttribute('data-revision'));
}

/** Waits for the engine's answer to the latest change: the map shows the world as it stands. */
async function expectMapCurrent(canvas: Locator) {
	await expect(canvas).toHaveAttribute('data-scene-revision', String(await revision(canvas)));
}

/**
 * A new world with land drawn and its settings panel open. `changes` counts the changes made
 * to the world from here, and `expectMapAfter` waits for the map to show the world as it
 * stands after exactly that many.
 */
async function worldWithSettingsOpen(page: Page) {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	const drawn = await revision(canvas);
	await page.getByRole('button', { name: 'World settings' }).click();
	const panel = page.getByRole('region', { name: 'World settings' });
	return {
		panel,
		rain: panel.getByRole('slider', { name: 'Rain', exact: true }),
		resetRain: panel.getByRole('button', { name: 'Reset Rain' }),
		changes: async () => (await revision(canvas)) - drawn,
		expectMapAfter: (changes: number) =>
			expect(canvas).toHaveAttribute('data-scene-revision', String(drawn + changes)),
	};
}

/** The red, green and blue the page shows at a point of the canvas. */
async function colorAt(page: Page, canvas: Locator, x: number, y: number): Promise<number[]> {
	const png = (await canvas.screenshot()).toString('base64');
	return page.evaluate(
		async ({ png, x, y }) => {
			const image = await createImageBitmap(
				await (await fetch(`data:image/png;base64,${png}`)).blob(),
			);
			const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
			if (!context) throw new Error('2D canvas context unavailable');
			context.drawImage(image, 0, 0);
			const scale =
				image.width / (document.querySelector('[aria-label="Map canvas"]')?.clientWidth ?? 1);
			return [
				...context
					.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1)
					.data.slice(0, 3),
			];
		},
		{ png, x, y },
	);
}

function channels(hex: string): number[] {
	return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}

/** Waits until the map is drawn in a style and scheme: its open sea, and the tone of its land. */
async function expectDrawnIn(page: Page, canvas: Locator, style: StylePack, scheme: Scheme) {
	await expect(canvas).toHaveAttribute('data-style', style.id);
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const deep = channels(style.palette[scheme][style.terrain.water.deep]);
	// The open sea is its deep tone under the print's grain, which moves a channel by no more
	// than its strength.
	const grain = Math.ceil(style.terrain.grain.strength * CHANNEL_MAX);
	await expect
		.poll(async () => {
			const sea = await colorAt(page, canvas, box.width - SEA_INSET_PX, SEA_INSET_PX);
			return Math.max(...sea.map((channel, k) => Math.abs(channel - (deep[k] ?? 0))));
		})
		.toBeLessThanOrEqual(COLOR_TOLERANCE + grain);
	const [red = 0, green = 0, blue = 0] = await colorAt(page, canvas, box.width / 2, box.height / 2);
	if (style === atlasStyle) {
		expect(green).toBeGreaterThan(red);
		expect(green).toBeGreaterThan(blue);
	} else if (style === parchmentStyle) {
		// Old paper: warm, its red above its blue.
		expect(red).toBeGreaterThan(blue);
	} else {
		expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeLessThan(NEUTRAL_WITHIN);
	}
}

/** Draws the world in a style, chosen from the Style panel, which is left shut. */
async function chooseStyle(page: Page, style: StylePack) {
	const button = page.getByRole('button', { name: 'Style settings', exact: true });
	if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
	await page
		.getByRole('region', { name: 'Style settings', exact: true })
		.getByRole('radio', { name: style.name, exact: true })
		.click();
	await button.click();
}

/** A guest turns the theme with the bar's button; someone signed in (the mock account) chooses it in the account menu. */
async function chooseTheme(page: Page, scheme: Scheme) {
	const toggle = page.getByRole('button', { name: 'Dark theme' });
	if (await toggle.count()) {
		if ((await toggle.getAttribute('aria-pressed')) !== String(scheme === 'dark'))
			await toggle.click();
	} else {
		await page.getByRole('button', { name: 'Account' }).click();
		await page.getByRole('menuitemradio', { name: scheme === 'dark' ? 'Dark' : 'Light' }).click();
		await page.keyboard.press('Escape');
	}
	const html = page.locator('html');
	if (scheme === 'dark') await expect(html).toHaveClass(/dark/);
	else await expect(html).not.toHaveClass(/dark/);
}

/** A laptop's width, at which the top bar's sides fill most of their room. */
const LAPTOP_WIDTH_PX = 1180;
/** How far the stages may stand from the middle of the top bar: a pixel either way, in rounding. */
const CENTERED_WITHIN_PX = 1;

/** What the cue beside the pointer says of what it is over: its first line, before the facts and the Details key. */
const cueOf = (page: Page) => page.locator('[data-slot="point-cue"] > div').first();

test('leaves out the site’s footer, so the map runs to the window’s foot', async ({ page }) => {
	await newWorld(page);
	await expect(page.getByRole('contentinfo')).toHaveCount(0);
});

test('keeps the stages in the middle of the top bar, with every control one height', async ({
	page,
}) => {
	await page.setViewportSize({ width: LAPTOP_WIDTH_PX, height: 800 });
	await newWorld(page);
	const bar = page.getByRole('banner');
	const stages = (await bar.getByRole('group', { name: 'Stage' }).boundingBox()) ?? undefined;
	const whole = (await bar.boundingBox()) ?? undefined;
	if (!stages || !whole) throw new Error('top bar not visible');
	expect(Math.abs(stages.x + stages.width / 2 - (whole.x + whole.width / 2))).toBeLessThanOrEqual(
		CENTERED_WITHIN_PX,
	);
	const controls = [
		bar.getByRole('link', { name: 'Your worlds' }),
		bar.getByRole('radio', { name: 'Terrain' }),
		bar.getByRole('button', { name: 'World settings' }),
		bar.getByRole('button', { name: 'Style settings', exact: true }),
		bar.getByRole('button', { name: /^Find/ }),
		bar.getByRole('button', { name: 'Export', exact: true }),
		bar.getByRole('button', { name: /^(Dark theme|Account)$/ }),
	];
	const heights = await Promise.all(
		controls.map(async (control) => (await control.boundingBox())?.height),
	);
	expect(new Set(heights).size).toBe(1);
	for (const [name, label] of [
		[/^Style settings$/, 'Style settings'],
		[/^Find/, 'Find a name'],
		[/^Export$/, 'Export'],
	] as const) {
		await bar.getByRole('button', { name }).hover();
		await expect(
			page.locator('[data-slot="tooltip-content"]').filter({ hasText: label }),
		).toBeVisible();
	}
});

test('closes the stage’s panel with Escape once nothing else is to back out of, the keyboard back on its button', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expectMapCurrent(canvas);
	const settingsButton = page.getByRole('button', { name: 'World settings' });
	await settingsButton.click();
	const settings = page.getByRole('region', { name: 'World settings' });
	await settings.getByRole('slider').first().focus();
	await page.keyboard.press('Escape');
	await expect(settings).toHaveCount(0);
	await expect(settingsButton).toBeFocused();

	// In Places, by its key, a name selected: Escape takes the selection away first.
	await page.keyboard.press('Shift+Digit2');
	await expect(page.getByRole('radio', { name: /^Places/ })).toHaveAttribute(
		'aria-checked',
		'true',
	);
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline).toBeVisible();
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	const field = page.getByRole('textbox', { name: /^Name this/ });
	await expect(field).toBeFocused();
	await page.keyboard.type('Aldmark');
	await page.keyboard.press('Enter');
	await expect(outline.getByRole('button', { name: /^Aldmark/ })).toHaveAttribute(
		'aria-current',
		'true',
	);
	await canvas.focus();
	await page.keyboard.press('Escape');
	await expect(outline.getByRole('button', { name: /^Aldmark/ })).not.toHaveAttribute(
		'aria-current',
		'true',
	);
	await expect(outline).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(outline).toHaveCount(0);
});

test('draws the map in color and without, in both themes, and keeps it across a reload', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await page.keyboard.press('ControlOrMeta+0');
	const styleButton = page.getByRole('button', { name: 'Style settings', exact: true });
	// The pointer rests on the button from here on: no brush is drawn over the map.
	await styleButton.hover();
	await expectDrawnIn(page, canvas, DEFAULT_STYLE, 'light');

	await chooseStyle(page, inkStyle);
	await styleButton.hover();
	await expectDrawnIn(page, canvas, inkStyle, 'light');

	// Choosing a style is a change to the world like any other: one undo step.
	await page.keyboard.press('ControlOrMeta+z');
	await expectDrawnIn(page, canvas, DEFAULT_STYLE, 'light');
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expectDrawnIn(page, canvas, inkStyle, 'light');

	await chooseStyle(page, parchmentStyle);
	await styleButton.hover();
	await expectDrawnIn(page, canvas, parchmentStyle, 'light');

	await chooseTheme(page, 'dark');
	await styleButton.hover();
	await expectDrawnIn(page, canvas, parchmentStyle, 'dark');

	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	await page.keyboard.press('ControlOrMeta+0');
	await styleButton.hover();
	await expectDrawnIn(page, canvas, parchmentStyle, 'dark');

	await chooseStyle(page, DEFAULT_STYLE);
	await styleButton.hover();
	await expectDrawnIn(page, canvas, DEFAULT_STYLE, 'dark');
});

test('sets the world’s names in another typeface from the Style panel, and keeps it across a reload', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(canvas);
	const styleButton = page.getByRole('button', { name: 'Style settings', exact: true });
	const typeface = (name: string) =>
		page.getByRole('group', { name: 'Typeface' }).getByRole('radio', { name, exact: true });
	await styleButton.click();
	await expect(typeface('Sans')).toBeChecked();
	// Each typeface is shown by letters drawn from its own face.
	for (const each of ['sans', 'serif', 'hand']) {
		await expect(page.locator(`[data-typeface-mark="${each}"] path`)).toHaveCount(1);
	}
	await typeface('Serif').click();
	await expect(typeface('Serif')).toBeChecked();
	await expectMapCurrent(canvas);
	// Choosing a typeface is a change to the world like any other: one undo step, which the
	// panel shows while it stays open.
	await page.keyboard.press('ControlOrMeta+z');
	await expect(typeface('Sans')).toBeChecked();
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect(typeface('Serif')).toBeChecked();
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	await styleButton.click();
	await expect(typeface('Serif')).toBeChecked();
	await expectMapCurrent(page.getByRole('application', { name: 'Map canvas' }));
});

test('draws land, keeps it across a reload, then undoes and redoes', async ({ page }) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');

	await page.reload();
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);

	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect(canvas).toHaveAttribute('data-op-count', '2');
});

test('switches tools from the keyboard', async ({ page }) => {
	await newWorld(page);
	await page.keyboard.press('e');
	await expect(page.getByRole('radio', { name: 'Water' })).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press('b');
	await expect(page.getByRole('radio', { name: 'Land' })).toHaveAttribute('aria-checked', 'true');
});

test('tells a guest where worlds are saved at the first stroke in a blank world', async ({
	page,
}) => {
	await newWorld(page);
	const notice = page.getByText('Worlds are saved in this browser');
	const generate = page.getByRole('button', { name: 'Generate a starter continent' });
	await expect(generate).toBeVisible();
	await expect(notice).toHaveCount(0);
	await drawLoop(page);
	await expect(notice).toBeVisible();
	await expect(generate).toHaveCount(0);
});

// Regression: the key opened the browser's own Save page, which reads as an export of the page.
test('takes Save for itself: it says where the world is kept, and the browser opens no Save page', async ({
	page,
}) => {
	await newWorld(page);
	await page.evaluate(() => {
		window.addEventListener('keydown', (event) => {
			if (event.key === 's')
				(window as unknown as { saveKept: boolean }).saveKept = event.defaultPrevented;
		});
	});
	await page.keyboard.press('ControlOrMeta+s');
	// By its case, apart from the notice of a first world, which may be up still: "Worlds are saved in this browser".
	await expect(
		page.locator('[data-sonner-toast]').filter({ hasText: /Saved in this browser/ }),
	).toBeVisible();
	expect(await page.evaluate(() => (window as unknown as { saveKept: boolean }).saveKept)).toBe(
		true,
	);
});

test('opens Style where the stage’s panel stands, each closing the other, and closes it with Escape, the keyboard back on its button', async ({
	page,
}) => {
	await newWorld(page);
	const settingsButton = page.getByRole('button', { name: 'World settings' });
	const styleButton = page.getByRole('button', { name: 'Style settings', exact: true });
	const settings = page.getByRole('region', { name: 'World settings' });
	const style = page.getByRole('region', { name: 'Style settings', exact: true });
	await settingsButton.click();
	await expect(settings).toBeVisible();

	await styleButton.click();
	await expect(style).toBeVisible();
	await expect(settings).toHaveCount(0);
	await expect(styleButton).toHaveAttribute('aria-pressed', 'true');
	await expect(settingsButton).toHaveAttribute('aria-pressed', 'false');

	await settingsButton.click();
	await expect(settings).toBeVisible();
	await expect(style).toHaveCount(0);

	// In Places the Outline is the stage's panel, open from the start: Style takes its place too.
	await page.keyboard.press('Shift+Digit2');
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline).toBeVisible();
	await styleButton.click();
	await expect(style).toBeVisible();
	await expect(outline).toHaveCount(0);

	// A tool's key still picks its tool while the panel is open, as beside the Outline.
	await style.getByRole('switch', { name: 'Title', exact: true }).focus();
	await page.keyboard.press('m');
	await expect(page.getByRole('radio', { name: 'Measure' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
	await page.keyboard.press('Escape');
	await expect(style).toHaveCount(0);
	await expect(styleButton).toBeFocused();
});

// Regression: Style and History opened over the Outline while its Details asked about unsaved changes.
test('keeps Style and History closed while unsaved Details hold the Outline open', async ({
	page,
}) => {
	const { cx, cy } = await dryLand(page);
	await page.keyboard.press('Shift+Digit2');
	await nameAt(page, cx, cy, 'land', 'Kestria');
	await page.getByRole('button', { name: 'Details', exact: true }).click();
	const details = page.getByRole('region', { name: 'Details of Kestria' });
	await details.getByRole('button', { name: 'Edit', exact: true }).click();
	await details.getByRole('textbox', { name: 'Description of Kestria' }).click();
	await page.keyboard.type('An island.');
	const question = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
	for (const name of ['Style settings', 'History']) {
		const button = page.getByRole('button', { name, exact: true });
		await button.click();
		await question.getByRole('button', { name: 'Keep editing' }).click();
		await expect(question).toHaveCount(0);
		await expect(button).toHaveAttribute('aria-pressed', 'false');
		await expect(details).toBeVisible();
	}
	await expect(page.getByRole('region', { name: 'Style settings', exact: true })).toHaveCount(0);
	await expect(page.getByRole('complementary', { name: 'History' })).toHaveCount(0);
});

test('keeps strokes undone before another as a branch in History, and goes back to them', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await page.keyboard.press('ControlOrMeta+z');
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	// Another change after the undo: the stroke undone is no longer what redo makes.
	await page.getByRole('button', { name: 'Style settings', exact: true }).click();
	await page
		.getByRole('region', { name: 'Style settings', exact: true })
		.getByRole('switch', { name: 'Frame' })
		.click();

	await page.getByRole('button', { name: 'History', exact: true }).click();
	const history = page.getByRole('complementary', { name: 'History' });
	await expect(page.getByRole('region', { name: 'Style settings', exact: true })).toHaveCount(0);
	const changes = history.getByRole('list', { name: 'Changes' }).getByRole('button');
	await expect(changes).toHaveText([
		/Opened/,
		/Painted land/,
		/Painted land/,
		/Decorations: Frame/,
	]);
	await expect(changes.nth(3)).toHaveAttribute('aria-current', 'step');
	// A guest's world keeps no versions, and says how one would.
	await expect(history.getByText('Sign in to save versions.')).toBeVisible();

	await changes.nth(2).click();
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await expect(changes.nth(2)).toHaveAttribute('aria-current', 'step');
	await changes.nth(3).click();
	await expect(canvas).toHaveAttribute('data-op-count', '1');

	await page.keyboard.press('Escape');
	await expect(history).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'History', exact: true })).toBeFocused();
});

// Regression: the editor's keys ran while a menu or a dialog had the keyboard. Escape on a menu
// of the bar closed the Outline too, a letter typed in a menu or in the Export dialog picked a
// tool behind it, and the dialog, opened from its menu by the keyboard, was left without it.
test('leaves a key pressed in a menu or a dialog to that: Escape closes it alone, and a letter picks no tool', async ({
	page,
}) => {
	await newWorld(page);
	await page.keyboard.press('Shift+Digit2');
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline).toBeVisible();
	const select = page.getByRole('radio', { name: 'Select' });
	await expect(select).toHaveAttribute('aria-checked', 'true');

	await page.getByRole('button', { name: 'Export', exact: true }).click();
	// The menu takes the keyboard a moment after it shows: a key pressed before that is the bar's.
	await expect(page.getByRole('menu')).toBeFocused();
	await page.keyboard.press('m');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(outline).toBeVisible();
	await expect(select).toHaveAttribute('aria-checked', 'true');

	await page.getByRole('button', { name: 'Export', exact: true }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('menuitem', { name: 'Export image...' })).toBeFocused();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Export image' });
	await expect(dialog).toBeVisible();
	await expect(dialog.locator(':focus')).toHaveCount(1);
	await page.keyboard.press('m');
	await expect(select).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(outline).toBeVisible();
});

// Regression: Space held moves the map, and the page took it from every button too, so Space
// pressed none of them.
test('presses the button the keyboard is on with Space, and still moves the map with Space held after a click', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const drag = async () => {
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x + STROKE_RADIUS_PX, from.y + STROKE_RADIUS_PX, {
			steps: STROKE_STEPS,
		});
		await page.mouse.up();
	};

	// The keyboard brought to a button: Space presses it.
	await page.keyboard.press('b');
	const grid = page.getByRole('button', { name: 'Show grid' });
	await grid.focus();
	await page.keyboard.press('Space');
	await expect(page.getByRole('button', { name: 'Show dot grid' })).toBeVisible();

	// A tool clicked keeps the keyboard, and Space held then moves the map: nothing is painted.
	await page.getByRole('radio', { name: 'Land' }).click();
	const strokes = Number(await canvas.getAttribute('data-op-count'));
	await page.keyboard.down('Space');
	await drag();
	await page.keyboard.up('Space');
	await expect(canvas).toHaveAttribute('data-op-count', String(strokes));
	await drag();
	await expect(canvas).toHaveAttribute('data-op-count', String(strokes + 1));
});

test('shows each tool’s key in the corner of its button, clear of its icon’s ink', async ({
	page,
}) => {
	await newWorld(page);
	const tools = page.getByRole('group', { name: 'Tools' }).getByRole('radio');
	const keys = await tools.evaluateAll(
		(controls, marginShare) =>
			controls.map((control) => {
				const cue = control.querySelector('[data-slot="key-cue"]');
				const icon = control.querySelector('svg')?.getBoundingClientRect();
				const at = cue?.getBoundingClientRect();
				const box = control.getBoundingClientRect();
				const margin = (icon?.width ?? 0) * marginShare;
				return {
					key: cue?.textContent?.trim(),
					named: control.getAttribute('aria-keyshortcuts'),
					clearOfIcon: Boolean(
						icon && at && (at.left >= icon.right - margin || at.top >= icon.bottom - margin),
					),
					inside: Boolean(at && at.right <= box.right && at.bottom <= box.bottom),
					size: `${box.width}x${box.height}`,
				};
			}),
		ICON_MARGIN_SHARE,
	);
	expect(keys.map(({ key }) => key)).toEqual(['B', 'E', 'T', 'F', 'P', 'H', 'M']);
	for (const { key, named, clearOfIcon, inside } of keys) {
		expect(named).toBe(key);
		expect(clearOfIcon).toBe(true);
		expect(inside).toBe(true);
	}
	// Every button of the bar is one size, with or without a cue.
	const others = await page
		.getByRole('button', { name: /^(Larger brush|Smaller brush|Undo|Redo)$/ })
		.evaluateAll((controls) =>
			controls.map((control) => {
				const { width, height } = control.getBoundingClientRect();
				return `${width}x${height}`;
			}),
		);
	expect(others).toHaveLength(4);
	expect(new Set([...keys.map(({ size }) => size), ...others]).size).toBe(1);

	// The key a cue shows is the key that works.
	await page.keyboard.press('m');
	await expect(page.getByRole('radio', { name: 'Measure' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
});

test('paints relief and cover, choosing what to paint from the options bar', async ({ page }) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');

	await page.keyboard.press('t');
	const relief = page.getByRole('group', { name: 'Relief to paint' });
	await expect(relief.getByRole('radio', { name: 'Mountains' })).toBeChecked();
	await page.keyboard.press('4');
	await expect(relief.getByRole('radio', { name: 'Lowland' })).toBeChecked();
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await expectMapCurrent(canvas);

	await page.keyboard.press('f');
	const cover = page.getByRole('group', { name: 'Cover to paint' });
	await cover.getByRole('radio', { name: 'Woodland' }).click();
	await expect(cover.getByRole('radio', { name: 'Woodland' })).toBeChecked();
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '3');
	await expectMapCurrent(canvas);

	await page.keyboard.press('b');
	await expect(page.getByRole('group', { name: /to paint$/ })).toHaveCount(0);
});

test('tunes the world from the settings panel, and undoes it', async ({ page }) => {
	const { panel, rain, resetRain, expectMapAfter } = await worldWithSettingsOpen(page);
	await expect(rain).toHaveAttribute('aria-valuenow', '0.9');
	await expect(resetRain).toHaveCount(0);

	await rain.focus();
	await page.keyboard.press('ArrowRight');
	await expect(rain).toHaveAttribute('aria-valuenow', '0.95');
	await expect(resetRain).toBeVisible();
	// The map is derived again with the setting.
	await expectMapAfter(1);

	// Undo reaches the setting while the keyboard is still in the panel.
	await page.keyboard.press('ControlOrMeta+z');
	await expect(rain).toHaveAttribute('aria-valuenow', '0.9');
	await expect(resetRain).toHaveCount(0);
	await page.getByRole('button', { name: 'Redo' }).click();
	await expect(rain).toHaveAttribute('aria-valuenow', '0.95');
	await expectMapAfter(3);

	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	await page.getByRole('button', { name: 'World settings' }).click();
	await expect(rain).toHaveAttribute('aria-valuenow', '0.95');
	await resetRain.click();
	await expect(rain).toHaveAttribute('aria-valuenow', '0.9');
	await expect(resetRain).toHaveCount(0);
	await panel.getByRole('button', { name: 'Close world settings' }).click();
	await expect(panel).toHaveCount(0);
});

test('changes a setting once, when its slider is let go', async ({ page }) => {
	const { rain, changes, expectMapAfter } = await worldWithSettingsOpen(page);
	await rain.scrollIntoViewIfNeeded();
	const thumb = await rain.boundingBox();
	if (!thumb) throw new Error('slider not visible');
	const x = thumb.x + thumb.width / 2;
	const y = thumb.y + thumb.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + SLIDER_DRAG_PX, y, { steps: SLIDER_DRAG_STEPS });
	// The slider follows the pointer; the world waits until it is let go.
	await expect(rain).not.toHaveAttribute('aria-valuenow', '0.9');
	expect(await changes()).toBe(0);
	await page.mouse.up();
	await expectMapAfter(1);
	expect(Number(await rain.getAttribute('aria-valuenow'))).toBeGreaterThan(0.9);

	// The whole drag is one undo.
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(rain).toHaveAttribute('aria-valuenow', '0.9');
	await expectMapAfter(2);
});

test('renames, exports, imports and deletes worlds', async ({ page }) => {
	await newWorld(page);
	await drawLoop(page);
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.getByRole('link', { name: 'Your worlds' }).click();

	const name = `Aldmere ${Date.now()}`;
	const card = page.getByRole('listitem').filter({ hasText: 'Untitled world' }).first();
	await card.getByRole('button', { name: /Options for/ }).click();
	await page.getByRole('menuitem', { name: 'Rename' }).click();
	await page.getByRole('textbox', { name: 'World name' }).fill(name);
	await page.getByRole('button', { name: 'Save' }).click();
	const renamed = page.getByRole('listitem').filter({ hasText: name });
	await expect(renamed).toBeVisible();
	await expect(renamed.getByText('No backup yet')).toBeVisible();

	await renamed.getByRole('button', { name: /Options for/ }).click();
	const downloading = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: 'Export backup' }).click();
	const download = await downloading;
	expect(download.suggestedFilename()).toBe(`${name}.world`);
	await expect(renamed.getByText('Backed up just now')).toBeVisible();
	const file = await download.path();

	await page.getByLabel('Import a world file').setInputFiles(file);
	await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(2);

	await renamed
		.first()
		.getByRole('button', { name: /Options for/ })
		.click();
	await page.getByRole('menuitem', { name: 'Delete' }).click();
	await page.getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(1);

	await page.getByRole('listitem').filter({ hasText: name }).getByRole('link').click();
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);
});

test('opens a world again where it was last looked at', async ({ page }) => {
	await newWorld(page);
	// The readout is named for what it shows and then for what a press on it does.
	const zoom = page.getByRole('button', { name: /^\d+\.\d×, Fit world$/ });
	const opened = await zoom.textContent();
	await page.keyboard.press('ControlOrMeta+=');
	await expect(zoom).not.toHaveText(opened ?? '');
	const closer = await zoom.textContent();
	// The view is kept once it has rested.
	await page.waitForTimeout(VIEW_RESTS_MS);
	await page.reload();
	await expect(zoom).toHaveText(closer ?? '');
});

// A world may begin with a starter continent (PLAN D94): strokes like any others, there when it opens.
test('begins a world with a starter continent, painted as strokes that are painted over like any others', async ({
	page,
}) => {
	await page.goto('/worlds');
	await makeWorld(page, 'starter');
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0');
	const begun = Number(await canvas.getAttribute('data-op-count'));
	expect(begun).toBeGreaterThan(STARTER_STROKES_AT_LEAST);
	// Nothing of it is this session's to take back.
	await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', String(begun + 1));
});

test('steps the alignment grid through lines, dots and off, and remembers it', async ({ page }) => {
	await newWorld(page);
	await page.getByRole('button', { name: 'Show grid' }).click();
	await expect(page.getByRole('button', { name: 'Show dot grid' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await page.keyboard.press("ControlOrMeta+'");
	await expect(page.getByRole('button', { name: 'Hide grid' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Hide grid' })).toBeVisible();
	await page.keyboard.press("ControlOrMeta+'");
	await expect(page.getByRole('button', { name: 'Show grid' })).toHaveAttribute(
		'aria-pressed',
		'false',
	);
});

test('lists the editor’s keys at their own key and from beside the zoom, and takes no tool’s key while it does', async ({
	page,
}) => {
	await newWorld(page);
	const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await page.keyboard.press('Shift+?');
	await expect(keys).toBeVisible();
	await expect(
		keys.getByRole('region', { name: 'Tools' }).getByText('Land', { exact: true }),
	).toBeVisible();
	// A key pressed over the list is the list's: the tool in hand stays in hand.
	await page.keyboard.press('e');
	await page.keyboard.press('Escape');
	await expect(keys).toBeHidden();
	await expect(page.getByRole('radio', { name: 'Land', exact: true })).toBeChecked();
	await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
	await expect(keys).toBeVisible();
});

test('measures a distance and clears it with Escape', async ({ page }) => {
	await newWorld(page);
	await page.keyboard.press('m');
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	await page.mouse.move(box.x + 200, box.y + 300);
	await page.mouse.down();
	await page.mouse.move(box.x + 500, box.y + 300, { steps: 5 });
	await page.mouse.up();
	await expect(page.getByText(/^Measured [\d,.]+ km$/)).toBeAttached();
	await page.keyboard.press('Escape');
	await expect(page.getByText(/^Measured/)).toHaveCount(0);
});

/** Paints a straight stroke across the canvas's middle, between two offsets from its center. */
async function drawAcross(page: Page, fromPx: number, toPx: number) {
	const box = await page.getByRole('application', { name: 'Map canvas' }).boundingBox();
	if (!box) throw new Error('canvas not visible');
	const cy = box.y + box.height / 2;
	await page.mouse.move(box.x + box.width / 2 + fromPx, cy);
	await page.mouse.down();
	for (let i = 1; i <= STROKE_STEPS; i++) {
		await page.mouse.move(
			box.x + box.width / 2 + fromPx + ((toPx - fromPx) * i) / STROKE_STEPS,
			cy,
		);
	}
	await page.mouse.up();
}

/**
 * A new world with a round land and no rain on it, so that no river runs where a test points.
 * Returns the canvas and where its middle is on the page.
 */
async function dryLand(page: Page) {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await page.getByRole('button', { name: 'World settings' }).click();
	await page.getByRole('slider', { name: 'Rain', exact: true }).focus();
	await page.keyboard.press('Home');
	await page.getByRole('button', { name: 'Close world settings' }).click();
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	// From farther out than a world opens, what is drawn is large enough on the ground for its name.
	await zoomAbout(page, middle, -1);
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	return { canvas, cx: middle.x, cy: middle.y };
}

/** Names what is at a point of the page, in the stage where things are named. */
async function nameAt(page: Page, x: number, y: number, noun: string, name: string) {
	await page.mouse.click(x, y);
	await expect(page.getByRole('textbox', { name: `Name this ${noun}` })).toBeFocused();
	await page.keyboard.type(name);
	await page.keyboard.press('Enter');
	await expect(outlineRow(page, name)).toBeVisible();
}

/** A name's row in the outline panel. */
function outlineRow(page: Page, name: string): Locator {
	return page
		.getByRole('region', { name: 'Outline' })
		.getByRole('button', { name: new RegExp(`^${name}`) });
}

/**
 * Where a name set across an area is drawn about a point of the page: the darkest pixel of a
 * strip along it, which lies in a glyph's ink. Far enough in, a name is drawn large enough to
 * read and to point at.
 */
async function nameInkAbout(
	page: Page,
	canvas: Locator,
	at: { x: number; y: number },
	half: { x: number; y: number } = AREA_NAME_STRIP_PX,
): Promise<{ x: number; y: number; darkerBy: number }> {
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const ink = await darkestAbout(page, canvas, { x: at.x - box.x, y: at.y - box.y }, half);
	return { x: box.x + ink.x, y: box.y + ink.y, darkerBy: ink.darkerBy };
}

/** The same, once the map has drawn the name there. */
async function drawnNameAbout(...at: Parameters<typeof nameInkAbout>) {
	let ink = await nameInkAbout(...at);
	await expect
		.poll(async () => {
			ink = await nameInkAbout(...at);
			return ink.darkerBy;
		})
		.toBeGreaterThan(NAME_DARKER_BY);
	return ink;
}

/**
 * Zooms in this many steps about a point of the page, or out where they are negative. The zoom's
 * keys zoom about the middle of what a panel leaves clear of the canvas; the wheel zooms about
 * the pointer, whatever is open.
 */
async function zoomAbout(page: Page, at: { x: number; y: number }, steps: number) {
	const zoom = page.getByRole('button', { name: /Fit world$/ });
	const before = (await zoom.textContent()) ?? '';
	await page.mouse.move(at.x, at.y);
	await page.keyboard.down('ControlOrMeta');
	await page.mouse.wheel(0, -(steps * Math.log(ZOOM_STEP)) / WHEEL_ZOOM_SENSITIVITY);
	await page.keyboard.up('ControlOrMeta');
	// The wheel is answered in the page's own time.
	await expect(zoom).not.toHaveText(before);
}

const WEST_PX = -60;
const EAST_PX = 60;
const FOREST_HALF_PX = 15;
/**
 * A point of the forest off its middle line: inside its edge wherever that has moved to, since
 * the edge of a stroke of the default brush, 18 pixels from the line, moves in by 7 at most.
 */
const IN_FOREST_PX = 8;
/** Where the pointer waits while the canvas is read, below the canvas's middle: on bare land. */
const PARK_BELOW_PX = 80;
/**
 * A name across an area is looked for this far either side of a point and either way across:
 * it runs through the roomiest part of its ground, about where it holds on.
 */
const AREA_NAME_STRIP_PX = { x: 60, y: 30 };
/** A drag this long moves the map. */
const PAN_BY_PX = 60;

test('names a forest in Places, and the name outlives a merge, a reload and its forest’s return', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	await page.keyboard.press('f');
	await drawAcross(page, WEST_PX - FOREST_HALF_PX, WEST_PX + FOREST_HALF_PX);
	await expectMapCurrent(canvas);

	// The other stage: its own tools, its own panel, and a pointer that says what a click would do.
	await page.getByRole('radio', { name: 'Places' }).click();
	await expect(canvas).toHaveAttribute('data-stage', 'places');
	await expect(page.getByRole('radio', { name: 'Select' })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Cover' })).toHaveCount(0);
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline.getByText(/There are no names yet/)).toBeVisible();
	await page.mouse.move(cx + WEST_PX, cy);
	await expect(cueOf(page)).toHaveText('Name this forest');
	await page.mouse.move(cx, cy + 80);
	await expect(cueOf(page)).toHaveText('Name this land');

	await nameAt(page, cx + WEST_PX, cy, 'forest', 'Greywood');
	const row = outline.getByRole('button', { name: /^Greywood/ });
	await expect(row).toHaveAttribute('aria-current', 'true');
	await page.mouse.move(cx + WEST_PX, cy + IN_FOREST_PX);
	await expect(cueOf(page)).toHaveText('Greywood, forest');

	// Its name is set across the forest: closer in it is ink where it was named, and a click
	// there selects it. Back out as far, about the same middle: the view is as it was.
	await page.keyboard.press('Escape');
	await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_READ_A_NAME);
	const zoomed = ZOOM_STEP ** ZOOMS_TO_READ_A_NAME;
	await page.mouse.move(cx, cy + PARK_BELOW_PX);
	const ink = await drawnNameAbout(page, canvas, { x: cx + WEST_PX * zoomed, y: cy });
	await page.mouse.click(ink.x, ink.y);
	await expect(row).toHaveAttribute('aria-current', 'true');
	// A double click on it types another name for it...
	const renaming = page.getByRole('textbox', { name: 'Name of this forest' });
	await page.mouse.dblclick(ink.x, ink.y);
	await expect(renaming).toBeFocused();
	await expect(renaming).toHaveValue('Greywood');
	await page.keyboard.press('Escape');
	await zoomAbout(page, { x: cx, y: cy }, -ZOOMS_TO_READ_A_NAME);
	// ...and so does one on the forest itself, where its name is too small to draw.
	await page.mouse.dblclick(cx + WEST_PX, cy + IN_FOREST_PX);
	await expect(renaming).toBeFocused();
	await page.keyboard.press('Escape');

	// A brush's key goes back to the stage where the land is shaped; the name stays on the map.
	await page.keyboard.press('f');
	await expect(page.getByRole('radio', { name: 'Terrain' })).toBeChecked();
	await drawAcross(page, EAST_PX - FOREST_HALF_PX, EAST_PX + FOREST_HALF_PX);
	await drawAcross(page, WEST_PX, EAST_PX);
	await expect(canvas).toHaveAttribute('data-op-count', '4');
	await expectMapCurrent(canvas);

	// One forest now, and the name is its: a click at its far end finds the same name.
	await page.keyboard.press('v');
	await expect(row).toBeVisible();
	await expect(outline.getByRole('heading', { name: 'Unplaced' })).toHaveCount(0);
	await page.mouse.click(cx, cy + 80);
	await page.keyboard.press('Escape');
	await expect(row).not.toHaveAttribute('aria-current', 'true');
	await page.mouse.click(cx + EAST_PX, cy);
	await expect(row).toHaveAttribute('aria-current', 'true');

	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	const reloaded = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(reloaded);
	// A reload opens in Terrain, whose panel is the world's settings: the outline is Places'.
	await page.keyboard.press('v');
	await expect(row).toBeVisible();

	// The forest cleared from under it, the name has nothing to hold on to, and says so...
	await page.keyboard.press('f');
	await page.keyboard.press('5');
	await drawLoop(page);
	await expectMapCurrent(reloaded);
	const places = page.getByRole('radio', { name: /^Places/ });
	await expect(places).toHaveAccessibleName('Places 1 unplaced');
	await page.keyboard.press('v');
	await expect(outline.getByRole('heading', { name: 'Unplaced' })).toBeVisible();
	// ...until the forest is back.
	await page.keyboard.press('ControlOrMeta+z');
	await expectMapCurrent(reloaded);
	await expect(places).toHaveAccessibleName('Places');
	await expect(outline.getByRole('heading', { name: 'Unplaced' })).toHaveCount(0);
	await expect(row).toBeVisible();
});

test('finds a name by typing part of it, from its key or the top bar, and goes to it', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	await page.keyboard.press('f');
	await drawAcross(page, WEST_PX - FOREST_HALF_PX, WEST_PX + FOREST_HALF_PX);
	await expectMapCurrent(canvas);
	await page.getByRole('radio', { name: 'Places' }).click();
	await nameAt(page, cx + WEST_PX, cy, 'forest', 'Greywood');
	await page.keyboard.press('Escape');
	const row = outlineRow(page, 'Greywood');
	await expect(row).not.toHaveAttribute('aria-current', 'true');

	// Its key opens the field ready to type in, from a text field too; the name chosen is selected.
	const field = page.getByPlaceholder('Type part of a name');
	await page.getByRole('button', { name: 'Search outline' }).click();
	await page.keyboard.press('ControlOrMeta+f');
	await expect(field).toBeFocused();
	await page.keyboard.type('grey');
	await expect(page.getByRole('option', { name: /^Greywood/ })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(field).toHaveCount(0);
	await expect(row).toHaveAttribute('aria-current', 'true');

	// The top bar has it in every stage, and Escape puts it away.
	await page.getByRole('radio', { name: 'Terrain' }).click();
	await page.getByRole('button', { name: /^Find/ }).click();
	await expect(field).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(field).toHaveCount(0);
});

test('points a name at another forest by dragging its label there, as one undo step', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	await page.keyboard.press('f');
	await drawAcross(page, WEST_PX - FOREST_HALF_PX, WEST_PX + FOREST_HALF_PX);
	await drawAcross(page, EAST_PX - FOREST_HALF_PX, EAST_PX + FOREST_HALF_PX);
	await expectMapCurrent(canvas);
	await page.keyboard.press('v');
	await nameAt(page, cx + WEST_PX, cy, 'forest', 'Greywood');
	await page.keyboard.press('Escape');
	const cue = cueOf(page);
	// Close enough that the name is drawn large enough to point at.
	await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_READ_A_NAME);
	const zoomed = ZOOM_STEP ** ZOOMS_TO_READ_A_NAME;
	const west = { x: cx + WEST_PX * zoomed, y: cy };
	const east = { x: cx + EAST_PX * zoomed, y: cy };
	const bare = { x: cx, y: cy + PARK_BELOW_PX };
	const nameOver = async (at: { x: number; y: number }) => {
		await page.mouse.move(at.x + 1, at.y);
		await page.mouse.move(at.x, at.y);
		return cue;
	};
	await page.mouse.move(bare.x, bare.y);
	const from = await drawnNameAbout(page, canvas, west);
	await expect(await nameOver(from)).toHaveText('Greywood, forest');

	// Let go over bare land, the name stays where it was: there is no forest there to name.
	const untouched = await revision(canvas);
	await page.mouse.down();
	await page.mouse.move(bare.x, bare.y, { steps: 5 });
	await expect(cue).toHaveText('No cover here');
	await page.mouse.up();
	expect(await revision(canvas)).toBe(untouched);
	await expect(await nameOver(east)).toHaveText('Name this forest');

	// Let go over the other forest, the name is its: one change. Its ink is found by how dark it is, so not while it is lit.
	await page.keyboard.press('Escape');
	await page.mouse.move(bare.x, bare.y);
	const again = await drawnNameAbout(page, canvas, west);
	await page.mouse.move(again.x, again.y);
	await page.mouse.down();
	await page.mouse.move(east.x, east.y, { steps: 5 });
	await expect(cue).toHaveText('Place Greywood here');
	await page.mouse.up();
	await expect.poll(() => revision(canvas)).toBe(untouched + 1);
	await expectMapCurrent(canvas);
	await expect(await nameOver(east)).toHaveText('Greywood, forest');
	await expect(await nameOver(west)).toHaveText('Name this forest');
	await page.keyboard.press('Escape');
	await page.mouse.move(bare.x, bare.y);
	await drawnNameAbout(page, canvas, east);

	// One undo takes it back.
	await page.keyboard.press('ControlOrMeta+z');
	await expectMapCurrent(canvas);
	await expect(await nameOver(west)).toHaveText('Greywood, forest');
});

test('says how long the map took to catch up with a change, to the hundredth of a second', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const readout = page.locator('[data-slot="loading-readout"]');
	// Whatever opening the world had to say has been said.
	await expect(readout).toHaveCount(0);
	// Seen whole, a stroke paints a land hundreds of kilometers across, raised from nothing:
	// a wait long enough to follow on any machine.
	await page.keyboard.press('ControlOrMeta+0');
	await drawLoop(page);
	await expectMapCurrent(canvas);
	await expect(readout).toHaveText(/^Map updated in\s+\d+\.\d{2} s$/);
	await expect(page.getByRole('progressbar')).toHaveCount(0);
	// The time makes way again, and took no click from the map under it.
	await expect(readout).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
});

test('shows a world’s map on its card, in the color scheme the page is shown in', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expectMapCurrent(canvas);
	await page.getByRole('link', { name: 'Your worlds' }).click();
	const card = page.getByRole('list', { name: 'Worlds' }).getByRole('listitem').first();
	const picture = card.locator('[data-slot="world-preview"] img');
	// Drawn once the world is left: it takes the engine a moment.
	await expect(picture).toBeVisible();
	const seen = () =>
		picture.evaluate(async (image: HTMLImageElement) => {
			await image.decode();
			const { naturalWidth: width, naturalHeight: height } = image;
			const context = new OffscreenCanvas(width, height).getContext('2d');
			if (!context) throw new Error('2D canvas context unavailable');
			context.drawImage(image, 0, 0);
			const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
			return { width, height, middle: at(width / 2, height / 2), corner: at(4, 4) };
		});
	const light = await seen();
	expect([light.width, light.height]).toEqual([640, 320]);
	// The land fills the middle of its picture, with the sea round it.
	const differs = (a: number[], b: number[]) =>
		Math.max(...a.map((channel, k) => Math.abs(channel - (b[k] ?? 0))));
	expect(differs(light.middle, light.corner)).toBeGreaterThan(COLOR_TOLERANCE * 4);
	const shownInLight = await picture.getAttribute('src');
	await chooseTheme(page, 'dark');
	await expect(picture).not.toHaveAttribute('src', shownInLight ?? '');
	const dark = await seen();
	expect(differs(dark.corner, light.corner)).toBeGreaterThan(COLOR_TOLERANCE * 4);
	// The card still opens its world, by its picture as by its name.
	await picture.click();
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
});

test('opens a world from its card with its map already there, and ready for the next stroke', async ({
	page,
}) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.getByRole('link', { name: 'Your worlds' }).click();
	const card = page.getByRole('list', { name: 'Worlds' }).getByRole('listitem').first();
	await expect(card).toBeVisible();
	// What the canvas says of its map the moment it is on the page: the scene's revision of the world's.
	await page.evaluate(() => {
		const seen: { first?: string } = {};
		(window as unknown as { mapAtFirst: typeof seen }).mapAtFirst = seen;
		new MutationObserver(() => {
			const map = document.querySelector('[aria-label="Map canvas"]');
			if (!map) return;
			seen.first ??= `${map.getAttribute('data-scene-revision')} of ${map.getAttribute('data-revision')}`;
		}).observe(document.body, { childList: true, subtree: true });
	});
	// The press on a card has its world opened and its map derived before the editor is there.
	await card.getByRole('link').click();
	await expect(canvas).toBeVisible();
	const atFirst = await page.evaluate(
		() => (window as unknown as { mapAtFirst: { first?: string } }).mapAtFirst.first,
	);
	expect(atFirst).toBe('1 of 1');
	// The engine that derived it ahead is the editor's own: a stroke goes on from there.
	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await expectMapCurrent(canvas);
});

test('views the map without changing it: what is named is selected, and nothing is painted, named or taken back', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	await page.keyboard.press('f');
	await drawAcross(page, WEST_PX - FOREST_HALF_PX, WEST_PX + FOREST_HALF_PX);
	await expectMapCurrent(canvas);
	await page.keyboard.press('v');
	await nameAt(page, cx + WEST_PX, cy, 'forest', 'Greywood');
	const outline = page.getByRole('region', { name: 'Outline' });
	const row = outline.getByRole('button', { name: /^Greywood/ });
	await page.keyboard.press('Escape');
	await expect(row).not.toHaveAttribute('aria-current', 'true');
	const changes = await revision(canvas);
	const strokes = (await canvas.getAttribute('data-op-count')) ?? '';

	await page.getByRole('radio', { name: 'View', exact: true }).click();
	await expect(canvas).toHaveAttribute('data-stage', 'view');
	// Only what looks is at hand: no brush, nothing to take back, no colors to change.
	await expect(page.getByRole('group', { name: 'Tools' }).getByRole('radio')).toHaveCount(3);
	await expect(page.getByRole('radio', { name: 'Select' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Style settings', exact: true })).toHaveCount(0);
	await expect(outline.getByRole('button', { name: 'Rename Greywood' })).toHaveCount(0);

	// The pointer says what is named under it, and nothing over land with no name.
	const cue = cueOf(page);
	await page.mouse.move(cx + WEST_PX, cy + IN_FOREST_PX);
	await expect(cue).toHaveText('Greywood, forest');
	await page.mouse.move(cx, cy + 80);
	await expect(cue).toHaveCount(0);
	await page.mouse.click(cx + WEST_PX, cy + IN_FOREST_PX);
	await expect(row).toHaveAttribute('aria-current', 'true');

	// Closer in, a double click on its name types none and zooms in, and a drag from its name moves the
	// map and leaves the name where it is. Its ink is found by how dark it is, so not while it is lit.
	await page.keyboard.press('Escape');
	await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_READ_A_NAME);
	const zoomed = ZOOM_STEP ** ZOOMS_TO_READ_A_NAME;
	await page.mouse.move(cx, cy + PARK_BELOW_PX);
	const ink = await drawnNameAbout(page, canvas, { x: cx + WEST_PX * zoomed, y: cy });
	const zoom = page.getByRole('button', { name: /×, Fit world/ });
	const before = (await zoom.textContent()) ?? '';
	await page.mouse.dblclick(ink.x, ink.y);
	await expect(zoom).not.toHaveText(before);
	await expect(page.locator('[data-name-field]')).toHaveCount(0);
	await page.mouse.move(ink.x, ink.y);
	await page.mouse.down();
	await page.mouse.move(ink.x + PAN_BY_PX, ink.y, { steps: 5 });
	await page.mouse.up();
	await page.keyboard.press('Escape');
	await page.mouse.move(cx, cy + PARK_BELOW_PX);
	await drawnNameAbout(page, canvas, { x: cx + WEST_PX * zoomed + PAN_BY_PX, y: cy });
	await zoomAbout(page, { x: cx, y: cy }, -ZOOMS_TO_READ_A_NAME);
	await page.keyboard.press('ControlOrMeta+0');

	// A brush's key does not leave the stage, a drag moves the map, and the keys that change a
	// world do nothing to it.
	await page.keyboard.press('b');
	await expect(canvas).toHaveAttribute('data-stage', 'view');
	await page.keyboard.press('a');
	await expect(page.getByRole('radio', { name: 'Select' })).toBeChecked();
	await drawAcross(page, EAST_PX - FOREST_HALF_PX, EAST_PX + FOREST_HALF_PX);
	await page.keyboard.press('ControlOrMeta+z');
	await page.keyboard.press('Delete');
	await expect(row).toBeVisible();
	expect(await revision(canvas)).toBe(changes);
	await expect(canvas).toHaveAttribute('data-op-count', strokes);

	// Left for the stage where things are named, the world can be changed again.
	await page.getByRole('radio', { name: /^Places/ }).click();
	await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
	await page.keyboard.press('ControlOrMeta+z');
	await expect(row).toHaveCount(0);
});

const FIELD_PX = -50;
const FIELD_RADIUS_PX = 30;
const FAR_END_PX = 60;
/** A second, smaller loop below the first: clear of the field the name is typed in, and joined to its ground. */
const JOINED_BELOW_PX = 50;
const JOINED_RADIUS_PX = 20;
/** A point of the first loop's ground that its name does not cover, from the canvas's middle. */
const ON_FIELD_PX = { x: FIELD_PX - 25, y: 30 };
/** Where the pointer waits while the canvas is read: on land, clear of every area and name. */
const PARK_PX = { x: FAR_END_PX + 40, y: 80 };
/**
 * Closer in, the area's name is looked for this far either side of its first loop's middle and
 * either way across: it runs through the roomiest part of both loops, below that middle.
 */
const FIELD_NAME_PX = { x: 60, y: 90 };

test('paints an area in Places, names it where it lies, reshapes it, and puts its name where it is dragged', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	const cue = cueOf(page);
	const field = page.getByRole('textbox', { name: 'Name this area' });
	const row = outlineRow(page, 'Hyrule Field');
	const zoomed = ZOOM_STEP ** ZOOMS_TO_READ_A_NAME;
	/** Where a point of the page, from the canvas's middle where the world opens, is drawn closer in. */
	const closer = (at: { x: number; y: number }) => ({
		x: cx + (at.x - cx) * zoomed,
		y: cy + (at.y - cy) * zoomed,
	});
	const zoomIn = async () => {
		await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_READ_A_NAME);
		await page.mouse.move(cx + PARK_PX.x, cy + PARK_PX.y);
	};
	const zoomOut = () => zoomAbout(page, { x: cx, y: cy }, -ZOOMS_TO_READ_A_NAME);

	// The Area tool's key goes to the stage where the map is named, with a brush to paint by.
	await page.keyboard.press('a');
	await expect(canvas).toHaveAttribute('data-stage', 'places');
	await expect(page.getByRole('radio', { name: 'Area' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Larger brush' })).toBeVisible();
	const strokes = page.getByRole('group', { name: 'What a stroke does' });
	await expect(strokes.getByRole('radio', { name: 'New' })).toBeChecked();
	await expect(strokes.getByRole('radio', { name: 'Extend' })).toHaveAttribute(
		'aria-disabled',
		'true',
	);

	// Ground given up with Escape leaves nothing behind.
	const untouched = await revision(canvas);
	await drawLoopAt(page, cx + FIELD_PX, cy, FIELD_RADIUS_PX);
	await expect(field).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(field).toHaveCount(0);
	expect(await revision(canvas)).toBe(untouched);

	// Painted and named: one change to the world, and none to the land. A stroke begun while
	// the name is half typed joins the same ground, and what was typed waits with it.
	await drawLoopAt(page, cx + FIELD_PX, cy, FIELD_RADIUS_PX);
	await expect(field).toBeFocused();
	expect(await revision(canvas)).toBe(untouched);
	await page.keyboard.type('Hyrule');
	await drawLoopAt(page, cx + FIELD_PX, cy + JOINED_BELOW_PX, JOINED_RADIUS_PX);
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('Hyrule');
	expect(await revision(canvas)).toBe(untouched);
	await page.keyboard.type(' Field');
	await page.keyboard.press('Enter');
	await expect(row).toBeVisible();
	expect(await revision(canvas)).toBe(untouched + 1);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	// Its name is set across it, through where its ground is roomiest: in its first loop, a
	// little toward the second. Read with Select in hand, which outlines no area.
	await page.keyboard.press('v');
	await page.keyboard.press('Escape');
	await zoomIn();
	await drawnNameAbout(page, canvas, closer({ x: cx + FIELD_PX, y: cy }), FIELD_NAME_PX);
	await zoomOut();
	await page.mouse.click(cx + ON_FIELD_PX.x, cy + ON_FIELD_PX.y);
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline.getByRole('heading', { name: 'Areas' })).toBeVisible();
	await expect(outline.getByRole('button', { name: /^Hyrule Field/ })).toHaveAttribute(
		'aria-current',
		'true',
	);

	// The pointer says its name on its ground, and the land's beside it.
	await page.keyboard.press('v');
	await page.mouse.move(cx + ON_FIELD_PX.x, cy + ON_FIELD_PX.y);
	await expect(cue).toHaveText('Hyrule Field, area');
	await page.mouse.move(cx + FAR_END_PX, cy);
	await expect(cue).toHaveText('Name this land');

	// A stroke adds ground to the area that is selected...
	await page.keyboard.press('a');
	await expect(strokes.getByRole('radio', { name: 'Extend' })).not.toHaveAttribute('aria-disabled');
	await page.keyboard.press('2');
	await expect(strokes.getByRole('radio', { name: 'Extend' })).toBeChecked();
	await drawAcross(page, FIELD_PX, FAR_END_PX);
	expect(await revision(canvas)).toBe(untouched + 2);
	await expect(field).toHaveCount(0);
	await expectMapCurrent(canvas);
	await page.keyboard.press('v');
	await page.mouse.move(cx + FAR_END_PX, cy + 4);
	await expect(cue).toHaveText('Hyrule Field, area');

	// ...and another takes it away again.
	await page.keyboard.press('a');
	await page.keyboard.press('3');
	await expect(strokes.getByRole('radio', { name: 'Erase' })).toBeChecked();
	await drawLoopAt(page, cx + FAR_END_PX, cy, FIELD_RADIUS_PX);
	await expectMapCurrent(canvas);
	await page.keyboard.press('v');
	// Nothing selected: the bar over a selected name stands over the map, by its name.
	await page.keyboard.press('Escape');
	await page.mouse.move(cx + FAR_END_PX, cy + 4);
	await expect(cue).toHaveText('Name this land');

	// Its name is taken along by a drag, closer in where it is drawn large enough to point at:
	// let go off its ground, the name stays where it stood.
	await zoomIn();
	const from = await drawnNameAbout(
		page,
		canvas,
		closer({ x: cx + FIELD_PX, y: cy }),
		FIELD_NAME_PX,
	);
	const beforeDrag = await revision(canvas);
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(cx + PARK_PX.x, cy + PARK_PX.y, { steps: 5 });
	await expect(cue).toHaveText('Outside Hyrule Field');
	await page.mouse.up();
	expect(await revision(canvas)).toBe(beforeDrag);

	// Let go on its own ground, where it has room, the name runs through there: one change.
	// Taken along, it was selected: with nothing selected the bar over a selected name is gone.
	const nameBar = page.getByRole('toolbar', { name: /^Name of the/ });
	await expect(nameBar).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(nameBar).toHaveCount(0);
	const to = closer({ x: cx + FIELD_PX, y: cy - FIELD_RADIUS_PX / 3 });
	await page.mouse.move(cx + PARK_PX.x, cy + PARK_PX.y);
	const again = await drawnNameAbout(
		page,
		canvas,
		closer({ x: cx + FIELD_PX, y: cy }),
		FIELD_NAME_PX,
	);
	await page.mouse.move(again.x, again.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 5 });
	await expect(cue).toHaveText('Place Hyrule Field here');
	await page.mouse.up();
	await expect.poll(() => revision(canvas)).toBe(beforeDrag + 1);
	await expectMapCurrent(canvas);
	await page.mouse.move(cx + PARK_PX.x, cy + PARK_PX.y);
	await drawnNameAbout(page, canvas, to);

	// The area, its shape and where its name was put are kept across a reload, which opens at
	// the view it was left at: closer in again, the name runs through where it was put.
	await zoomOut();
	await page.waitForTimeout(VIEW_RESTS_MS);
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	const reloaded = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(reloaded);
	await zoomIn();
	await drawnNameAbout(page, reloaded, to);
	await zoomOut();
	await page.keyboard.press('v');
	await expect(row).toBeVisible();
	await page.mouse.move(cx + ON_FIELD_PX.x, cy + ON_FIELD_PX.y);
	await expect(cue).toHaveText('Hyrule Field, area');

	// Removed with its name: its ground goes with it.
	await page.mouse.click(cx + ON_FIELD_PX.x, cy + ON_FIELD_PX.y);
	await expect(outline.getByRole('button', { name: /^Hyrule Field/ })).toHaveAttribute(
		'aria-current',
		'true',
	);
	await page.keyboard.press('Delete');
	await expect(row).toHaveCount(0);
	await page.mouse.move(cx + ON_FIELD_PX.x, cy + ON_FIELD_PX.y);
	await expect(cue).toHaveText('Name this land');
});

/** Where the test's two realms are painted, from the canvas's middle: a loop round each half of the land. */
const REALM_OFF_PX = 75;
const REALM_RADIUS_PX = 60;
/** A loop out at sea, west of the land and clear of every panel: nothing for a realm to hold. */
const AT_SEA_PX = -330;
const AT_SEA_RADIUS_PX = 30;
/**
 * From the canvas's middle: a point of each realm that its name does not cover, where the east
 * takes land from the west, and where land is given to no one.
 */
const IN_WEST_PX = { x: -80, y: 38 };
const IN_EAST_PX = { x: 70, y: 38 };
const TAKEN_PX = { x: -30, y: -45 };
const CLEARED_PX = { x: 60, y: -50 };
/** A realm's band is at least this much warmer than the ground it lies on, of 255. */
const REALM_TINT = 20;
/** A border's line is at least this much darker than the land beside it, of 255. */
const LINE_DARKER_BY = 40;

/** The red, green and blue of every pixel along a level line of the canvas, between two points of it. */
async function rowColors(
	page: Page,
	canvas: Locator,
	y: number,
	fromX: number,
	toX: number,
): Promise<number[][]> {
	const png = (await canvas.screenshot()).toString('base64');
	return page.evaluate(
		async ({ png, y, fromX, toX }) => {
			const image = await createImageBitmap(
				await (await fetch(`data:image/png;base64,${png}`)).blob(),
			);
			const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
			if (!context) throw new Error('2D canvas context unavailable');
			context.drawImage(image, 0, 0);
			const scale =
				image.width / (document.querySelector('[aria-label="Map canvas"]')?.clientWidth ?? 1);
			const from = Math.round(fromX * scale);
			const width = Math.max(1, Math.round((toX - fromX) * scale));
			const { data } = context.getImageData(from, Math.round(y * scale), width, 1);
			return Array.from({ length: width }, (_, k) => [...data.slice(k * 4, k * 4 + 3)]);
		},
		{ png, y, fromX, toX },
	);
}

test('founds realms in Places, shows whose land is whose, and keeps them across a reload', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const cue = cueOf(page);
	const field = page.getByRole('textbox', { name: 'Name this realm' });
	/** The colors along the canvas's middle line, from a point of it to another, by where the land's middle is. */
	const along = (fromPx: number, toPx: number, downPx = 0) =>
		rowColors(page, canvas, cy - box.y + downPx, cx - box.x + fromPx, cx - box.x + toPx);
	const warmest = (colors: number[][], cooler: 1 | 2) =>
		Math.max(...colors.map((color) => (color[0] ?? 0) - (color[cooler] ?? 0)));
	// The pointer rests off the map while its colors are read: no brush is drawn over them.
	const rest = () => page.getByRole('button', { name: 'Style settings', exact: true }).hover();

	// The Realm tool's key goes to the stage where the map is named, with a brush to paint by.
	await page.keyboard.press('r');
	await expect(canvas).toHaveAttribute('data-stage', 'places');
	await expect(page.getByRole('radio', { name: 'Realm' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Larger brush' })).toBeVisible();
	const strokes = page.getByRole('group', { name: 'What a stroke does' });
	await expect(strokes.getByRole('radio', { name: 'New' })).toBeChecked();
	await expect(strokes.getByRole('radio', { name: 'Extend' })).toHaveAttribute(
		'aria-disabled',
		'true',
	);
	await expect(strokes.getByRole('radio', { name: 'Erase' })).not.toHaveAttribute('aria-disabled');
	await rest();
	const bare = await along(-REALM_OFF_PX - REALM_RADIUS_PX, 0);
	expect(warmest(bare, 1)).toBeLessThan(REALM_TINT);

	// A stroke that takes in no land founds nothing, and says so.
	const untouched = await revision(canvas);
	await drawLoopAt(page, cx + AT_SEA_PX, cy, AT_SEA_RADIUS_PX);
	await expect(page.getByText(/A realm must be on land/)).toBeVisible();
	await expect(field).toHaveCount(0);
	expect(await revision(canvas)).toBe(untouched);

	// Land given up with Escape leaves nothing behind.
	await drawLoopAt(page, cx - REALM_OFF_PX, cy, REALM_RADIUS_PX);
	await expect(field).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(field).toHaveCount(0);
	expect(await revision(canvas)).toBe(untouched);

	// Painted and named: one change to the world. The realm is the land the stroke took in,
	// and its name stands on it.
	await drawLoopAt(page, cx - REALM_OFF_PX, cy, REALM_RADIUS_PX);
	await expect(field).toBeFocused();
	await page.keyboard.type('Arendor');
	await page.keyboard.press('Enter');
	await expect(outlineRow(page, 'Arendor')).toBeVisible();
	expect(await revision(canvas)).toBe(untouched + 1);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await expectMapCurrent(canvas);
	const outline = page.getByRole('region', { name: 'Outline' });
	await expect(outline.getByRole('heading', { name: 'Realms' })).toBeVisible();
	await expect(outline.getByRole('button', { name: /^Arendor/ })).toHaveAttribute(
		'aria-current',
		'true',
	);

	// Its land shows in its color, banded inside its edge: red where the bare ground was not.
	await rest();
	await expect
		.poll(async () => warmest(await along(-REALM_OFF_PX - REALM_RADIUS_PX, 0), 1))
		.toBeGreaterThan(REALM_TINT);

	// A second realm takes the next color, and a line is drawn where the two meet overland.
	await page.keyboard.press('r');
	await page.keyboard.press('Escape');
	await drawLoopAt(page, cx + REALM_OFF_PX, cy, REALM_RADIUS_PX);
	await expect(field).toBeFocused();
	await page.keyboard.type('Belmark');
	await page.keyboard.press('Enter');
	await expect(outlineRow(page, 'Belmark')).toBeVisible();
	await expectMapCurrent(canvas);
	await rest();
	// Belmark's band is amber, where Arendor's is rose: green well above blue.
	await expect
		.poll(async () =>
			warmest(
				(await along(0, REALM_OFF_PX + REALM_RADIUS_PX)).map(([, g = 0, b = 0]) => [g, b, b]),
				1,
			),
		)
		.toBeGreaterThan(REALM_TINT);
	const across = await along(-REALM_RADIUS_PX, REALM_RADIUS_PX, REALM_RADIUS_PX / 2);
	const lightness = across.map(([r = 0, g = 0, b = 0]) => (r + g + b) / 3);
	expect(Math.max(...lightness) - Math.min(...lightness)).toBeGreaterThan(LINE_DARKER_BY);

	// Belmark, founded last, is selected still.
	await expect(outline.getByRole('button', { name: /^Belmark/ })).toHaveAttribute(
		'aria-current',
		'true',
	);
	// The pointer says whose land it is over, with nothing selected: the bar over a selected
	// name stands over the map, by its name.
	await page.keyboard.press('v');
	await page.keyboard.press('Escape');
	await page.mouse.move(cx + IN_WEST_PX.x, cy + IN_WEST_PX.y);
	await expect(cue).toHaveText('Arendor, realm');
	await page.mouse.move(cx + IN_EAST_PX.x, cy + IN_EAST_PX.y);
	await expect(cue).toHaveText('Belmark, realm');

	// Selected again from the outline, a stroke gives Belmark more land, taken from whoever
	// holds it...
	await outline.getByRole('button', { name: /^Belmark/ }).click();
	await expect(outline.getByRole('button', { name: /^Belmark/ })).toHaveAttribute(
		'aria-current',
		'true',
	);
	await page.keyboard.press('r');
	await expect(strokes.getByRole('radio', { name: 'Extend' })).not.toHaveAttribute('aria-disabled');
	await page.keyboard.press('2');
	await expect(strokes.getByRole('radio', { name: 'Extend' })).toBeChecked();
	const beforeAdd = await revision(canvas);
	await drawLoopAt(page, cx + TAKEN_PX.x, cy + TAKEN_PX.y, AT_SEA_RADIUS_PX / 2);
	expect(await revision(canvas)).toBe(beforeAdd + 1);
	await expect(field).toHaveCount(0);
	await expectMapCurrent(canvas);
	// Regression: a tooltip the pointer brought up took the Escape, and Belmark stayed selected.
	await page.keyboard.press('v');
	const bar = page.getByRole('toolbar', { name: 'Name of the realm' });
	await bar.getByRole('button', { name: 'Hide name' }).hover();
	await expect(
		page.locator('[data-slot="tooltip-content"]').filter({ hasText: 'Hide name' }),
	).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(bar).toHaveCount(0);
	await page.mouse.move(cx + TAKEN_PX.x, cy + TAKEN_PX.y);
	await expect(cue).toHaveText('Belmark, realm');

	// ...and another gives land to no one.
	await page.keyboard.press('r');
	await page.keyboard.press('3');
	await expect(strokes.getByRole('radio', { name: 'Erase' })).toBeChecked();
	await drawLoopAt(page, cx + CLEARED_PX.x, cy + CLEARED_PX.y, AT_SEA_RADIUS_PX / 2);
	await expectMapCurrent(canvas);
	await page.keyboard.press('v');
	await page.mouse.move(cx + CLEARED_PX.x, cy + CLEARED_PX.y);
	await expect(cue).toHaveText('Name this land');

	// The realms, their land and their colors are kept across a reload.
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	const reloaded = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(reloaded);
	await rest();
	await expect
		.poll(async () => warmest(await along(-REALM_OFF_PX - REALM_RADIUS_PX, 0), 1))
		.toBeGreaterThan(REALM_TINT);
	await page.keyboard.press('v');
	await expect(outlineRow(page, 'Arendor')).toBeVisible();
	await expect(outlineRow(page, 'Belmark')).toBeVisible();
	await page.mouse.move(cx + IN_WEST_PX.x, cy + IN_WEST_PX.y);
	await expect(cue).toHaveText('Arendor, realm');

	// Removed with its name, a realm's land is no one's: the pointer finds only the land there.
	await page.mouse.click(cx + IN_WEST_PX.x, cy + IN_WEST_PX.y);
	await expect(outline.getByRole('button', { name: /^Arendor/ })).toHaveAttribute(
		'aria-current',
		'true',
	);
	await page.keyboard.press('Delete');
	await expect(outlineRow(page, 'Arendor')).toHaveCount(0);
	await page.mouse.move(cx + IN_WEST_PX.x, cy + IN_WEST_PX.y + 6);
	await expect(cue).toHaveText('Name this land');
});

/** The red, green and blue of the pixels along a straight line of the canvas, a pixel apart, from one point of it to another. */
async function lineColors(
	page: Page,
	canvas: Locator,
	from: { x: number; y: number },
	to: { x: number; y: number },
): Promise<number[][]> {
	const png = (await canvas.screenshot()).toString('base64');
	return page.evaluate(
		async ({ png, from, to }) => {
			const image = await createImageBitmap(
				await (await fetch(`data:image/png;base64,${png}`)).blob(),
			);
			const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
			if (!context) throw new Error('2D canvas context unavailable');
			context.drawImage(image, 0, 0);
			const scale =
				image.width / (document.querySelector('[aria-label="Map canvas"]')?.clientWidth ?? 1);
			const steps = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) * scale));
			return Array.from({ length: steps + 1 }, (_, k) => {
				const x = Math.round((from.x + ((to.x - from.x) * k) / steps) * scale);
				const y = Math.round((from.y + ((to.y - from.y) * k) / steps) * scale);
				return [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
			});
		},
		{ png, from, to },
	);
}

/** From the canvas's middle: where the test's village is put, and how far it is then dragged. */
const VILLAGE_PX = { x: -40, y: -30 };
const DRAGGED_BY_PX = { x: -30, y: 50 };
/** The land's shore lies about this far east of its middle: the loop's radius and half the brush. */
const SHORE_PX = 138;
/** Zooming in this many times from where `dryLand` leaves the view reaches the closest magnification. */
const ZOOMS_TO_CLOSEST = 6;
/** At the closest magnification a line this long from a capital's middle runs out past its ring. */
const MARK_SCAN_PX = 40;
/** A point of a star runs out at least this many times as far as the gap between two of its points. */
const POINT_OF_GAP = 1.5;
/** Zooming in this many times from where `dryLand` leaves the view draws a name large enough to read off the canvas. */
const ZOOMS_TO_READ_A_NAME = 4;
/** Presses of the zoom's key that make a village's name large enough, and leave it clear of the outline. */
const ZOOMS_BY_KEY = 3;
/** A village's name is looked for in a strip beside its mark: this far out to its middle, this long and this tall. */
const NAME_STRIP_PX = { out: 22, half: { x: 14, y: 3 } };
/** A name's ink is at least this much darker than the land it is set on, of 255. */
const NAME_DARKER_BY = 60;
/** The pointer waits this far inside a corner of the canvas, out of the way of what is read. */
const CORNER_INSET_PX = 20;

test('puts settlements in Places, each named beside its mark and held to the shore it is put by, and moves one by a drag', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const cue = cueOf(page);
	const field = (noun: string) => page.getByRole('textbox', { name: `Name this ${noun}` });
	const outline = page.getByRole('region', { name: 'Outline' });
	const row = (name: string) => outline.getByRole('button', { name: new RegExp(`^${name}`) });
	const village = { x: cx + VILLAGE_PX.x, y: cy + VILLAGE_PX.y };
	/** How much darker than the land the darkest pixel of a strip about a point of the page is. */
	const inkAbout = async (at: { x: number; y: number }) =>
		(await darkestAbout(page, canvas, { x: at.x - box.x, y: at.y - box.y }, NAME_STRIP_PX.half))
			.darkerBy;

	// The Settlement tool's key goes to the stage where the map is named. It takes no brush:
	// what it puts is chosen in the options bar.
	await page.keyboard.press('s');
	await expect(canvas).toHaveAttribute('data-stage', 'places');
	await expect(page.getByRole('radio', { name: 'Settlement' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Larger brush' })).toHaveCount(0);
	const kinds = page.getByRole('group', { name: 'What to put on the map' });
	await expect(kinds.getByRole('radio', { name: 'Village' })).toBeChecked();

	// Its tooltip shows the key that frees a settlement from the shore as a key cap, called
	// what the keyboard in use calls it.
	const apple = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
	await page.getByRole('radio', { name: 'Settlement' }).hover();
	const hint = page.locator('[data-slot="tooltip-content"] p');
	await expect(hint.locator('kbd')).toHaveText(apple ? 'Option' : 'Alt');
	await expect(hint).toContainText('to place it exactly');

	// The pointer says what a click would put, and one given up with Escape leaves nothing.
	const untouched = await revision(canvas);
	await page.mouse.move(village.x, village.y);
	await expect(cue).toHaveText('Village here');
	await page.mouse.click(village.x, village.y);
	await expect(field('village')).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(field('village')).toHaveCount(0);
	expect(await revision(canvas)).toBe(untouched);

	// Put and named: one change to the world and none to the land.
	await page.mouse.click(village.x, village.y);
	await expect(field('village')).toBeFocused();
	await page.keyboard.type('Holt');
	await page.keyboard.press('Enter');
	await expect(row('Holt')).toBeVisible();
	expect(await revision(canvas)).toBe(untouched + 1);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expectMapCurrent(canvas);
	await expect(outline.getByRole('heading', { name: 'Settlements' })).toBeVisible();
	await expect(row('Holt')).toHaveAttribute('aria-current', 'true');
	await expect(row('Holt')).toContainText('Village');

	// Its name is set on the map, to the right of its mark: closer in it is ink beside the
	// mark, and nothing is to the mark's left. The zoom's keys keep the middle of what the
	// outline leaves clear in its place. Over the name the pointer means the village. The
	// pointer waits in a far corner while the canvas is read, and nothing is selected, so
	// neither what the pointer says nor a ring round the mark is taken for the name.
	await page.keyboard.press('Escape');
	const panel = await outline.boundingBox();
	if (!panel) throw new Error('outline not visible');
	const middleX = (box.x + panel.x) / 2;
	for (let i = 0; i < ZOOMS_BY_KEY; i++) await page.keyboard.press('ControlOrMeta+=');
	const zoomed = ZOOM_STEP ** ZOOMS_BY_KEY;
	const near = {
		x: middleX + (village.x - middleX) * zoomed,
		y: cy + (village.y - cy) * zoomed,
	};
	const named = { x: near.x + NAME_STRIP_PX.out, y: near.y };
	await page.mouse.move(box.x + CORNER_INSET_PX, box.y + box.height - CORNER_INSET_PX);
	await expect.poll(() => inkAbout(named)).toBeGreaterThan(NAME_DARKER_BY);
	expect(await inkAbout({ x: near.x - NAME_STRIP_PX.out, y: near.y })).toBeLessThan(NAME_DARKER_BY);
	await page.mouse.move(named.x + 1, named.y);
	await page.mouse.move(named.x, named.y);
	await expect(cue).toHaveText('Holt, village');
	// Back out as far, about the same middle: the view is as it was.
	for (let i = 0; i < ZOOMS_BY_KEY; i++) await page.keyboard.press('ControlOrMeta+-');

	// Over its mark the pointer says its name, and a click there selects it and puts nothing.
	await expect(row('Holt')).not.toHaveAttribute('aria-current', 'true');
	await page.mouse.move(village.x + 1, village.y);
	await page.mouse.move(village.x, village.y);
	await expect(cue).toHaveText('Holt, village');
	await page.mouse.click(village.x, village.y);
	await expect(row('Holt')).toHaveAttribute('aria-current', 'true');
	await expect(page.locator('[data-name-field]')).toHaveCount(0);
	expect(await revision(canvas)).toBe(untouched + 1);

	// By the shore a town would stand on it, and the key that frees it puts it where the
	// pointer is: the pointer says which before the click.
	await page.keyboard.press('2');
	await expect(kinds.getByRole('radio', { name: 'Town' })).toBeChecked();
	await page.mouse.move(cx + SHORE_PX - 1, cy);
	await page.mouse.move(cx + SHORE_PX, cy);
	await expect(cue).toHaveText('Town here, on the shore');
	await page.keyboard.down('Alt');
	await expect(cue).toHaveText('Town here');
	await page.keyboard.up('Alt');
	await expect(cue).toHaveText('Town here, on the shore');
	await page.mouse.click(cx + SHORE_PX, cy);
	await expect(field('town')).toBeFocused();
	await page.keyboard.type('Port');
	await page.keyboard.press('Enter');
	await expect(row('Port')).toBeVisible();
	await expectMapCurrent(canvas);
	await expect(row('Port')).toContainText('Town');

	// A capital, put at the map's very middle: a number key chooses what the tool puts.
	await page.keyboard.press('4');
	await expect(kinds.getByRole('radio', { name: 'Capital' })).toBeChecked();
	await page.mouse.move(cx + 1, cy);
	await page.mouse.move(cx, cy);
	await expect(cue).toHaveText('Capital here');
	await page.mouse.click(cx, cy);
	await expect(field('capital')).toBeFocused();
	await page.keyboard.type('Seat');
	await page.keyboard.press('Enter');
	await expect(row('Seat')).toBeVisible();
	await expectMapCurrent(canvas);
	expect(await revision(canvas)).toBe(untouched + 3);

	// A drag takes a mark along, and its name with it: one change, taken back by one undo.
	const beforeDrag = await revision(canvas);
	const dropped = { x: village.x + DRAGGED_BY_PX.x, y: village.y + DRAGGED_BY_PX.y };
	await page.mouse.move(village.x, village.y);
	await page.mouse.down();
	await page.mouse.move(dropped.x, dropped.y, { steps: 5 });
	await expect(cue).toHaveText('Move Holt here');
	await page.mouse.up();
	await expect.poll(() => revision(canvas)).toBe(beforeDrag + 1);
	await expectMapCurrent(canvas);
	await page.mouse.move(dropped.x + 1, dropped.y);
	await page.mouse.move(dropped.x, dropped.y);
	await expect(cue).toHaveText('Holt, village');
	await page.keyboard.press('ControlOrMeta+z');
	await expectMapCurrent(canvas);
	await page.mouse.move(village.x + 1, village.y);
	await page.mouse.move(village.x, village.y);
	await expect(cue).toHaveText('Holt, village');

	// The settlements are kept across a reload, each as what it was.
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	const reloaded = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(reloaded);
	await page.keyboard.press('s');
	for (const name of ['Holt', 'Port', 'Seat']) await expect(row(name)).toBeVisible();
	await page.mouse.move(village.x + 1, village.y);
	await page.mouse.move(village.x, village.y);
	await expect(cue).toHaveText('Holt, village');

	// Seen from close, the capital is drawn as a star in a ring. A line from its middle runs
	// through ink, paper, then the ring's ink; and the star's ink runs farther up, along one of
	// its points, than to the side, into the gap between two.
	await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_CLOSEST);
	await page.getByRole('button', { name: 'Style settings', exact: true }).hover();
	const { symbol, 'symbol-halo': halo } = DEFAULT_STYLE.palette.light;
	const apart = (color: number[], hex: string) =>
		Math.hypot(...channels(hex).map((channel, k) => channel - (color[k] ?? 0)));
	/** How many pixels each run of ink and of paper takes along a line from the capital's middle. */
	const runs = async (dx: number, dy: number) => {
		const middle = { x: cx - box.x, y: cy - box.y };
		const colors = await lineColors(page, reloaded, middle, {
			x: middle.x + dx * MARK_SCAN_PX,
			y: middle.y + dy * MARK_SCAN_PX,
		});
		const lengths: { ink: boolean; length: number }[] = [];
		for (const color of colors) {
			const ink = apart(color, symbol) < apart(color, halo);
			const last = lengths.at(-1);
			if (last && last.ink === ink) last.length += 1;
			else lengths.push({ ink, length: 1 });
		}
		return lengths;
	};
	await expect
		.poll(async () => (await runs(1, 0)).slice(0, 4).map(({ ink }) => ink))
		.toEqual([true, false, true, false]);
	const [side] = await runs(1, 0);
	const up = await runs(0, -1);
	expect(up.slice(0, 4).map(({ ink }) => ink)).toEqual([true, false, true, false]);
	expect(up[0]?.length ?? 0).toBeGreaterThan((side?.length ?? 0) * POINT_OF_GAP);

	// Removed with its name: its mark goes with it.
	await page.keyboard.press('ControlOrMeta+0');
	await page
		.getByRole('region', { name: 'Outline' })
		.getByRole('button', { name: /^Seat/ })
		.click();
	await page.keyboard.press('Delete');
	await expect(
		page.getByRole('region', { name: 'Outline' }).getByRole('button', { name: /^Seat/ }),
	).toHaveCount(0);
});

/** From the canvas's middle: where the test's two settlements stand, either side of it. */
const HOLT_PX = { x: -75, y: 0 };
const WICK_PX = { x: 75, y: 0 };
/** A trail is drawn up to the road from this far south of the canvas's middle. */
const TRAIL_FROM_PX = 80;
/** Zooming in this many times makes a road's line well over a pixel wide. */
const ZOOMS_TO_READ_A_LINE = 3;
/** A line is looked for across a strip this long and this wide, about where it is expected. */
const STRIP_PX = { along: 70, across: 4 };
/** A line's ink is at least this much darker than the land it crosses, of 255. */
const ROAD_DARKER_BY = 60;

/**
 * The darkest pixel of a part of the canvas about a point of it: where it is, and how much
 * darker it is than the part's middling tone, of 255.
 */
async function darkestAbout(
	page: Page,
	canvas: Locator,
	at: { x: number; y: number },
	half: { x: number; y: number },
): Promise<{ x: number; y: number; darkerBy: number }> {
	const png = (await canvas.screenshot()).toString('base64');
	return page.evaluate(
		async ({ png, at, half }) => {
			const image = await createImageBitmap(
				await (await fetch(`data:image/png;base64,${png}`)).blob(),
			);
			const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
			if (!context) throw new Error('2D canvas context unavailable');
			context.drawImage(image, 0, 0);
			const scale =
				image.width / (document.querySelector('[aria-label="Map canvas"]')?.clientWidth ?? 1);
			const left = Math.round((at.x - half.x) * scale);
			const top = Math.round((at.y - half.y) * scale);
			const width = Math.max(1, Math.round(half.x * 2 * scale));
			const height = Math.max(1, Math.round(half.y * 2 * scale));
			const { data } = context.getImageData(left, top, width, height);
			const tones = Array.from(
				{ length: width * height },
				(_, k) => ((data[k * 4] ?? 0) + (data[k * 4 + 1] ?? 0) + (data[k * 4 + 2] ?? 0)) / 3,
			);
			const middling = [...tones].sort((a, b) => a - b)[Math.floor(tones.length / 2)] ?? 0;
			const least = Math.min(...tones);
			const k = tones.indexOf(least);
			return {
				x: (left + (k % width)) / scale,
				y: (top + Math.floor(k / width)) / scale,
				darkerBy: middling - least,
			};
		},
		{ png, at, half },
	);
}

test('draws roads in Places from one settlement to another, joins a trail to a road, and removes one', async ({
	page,
}) => {
	const { canvas, cx, cy } = await dryLand(page);
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const cue = cueOf(page);
	const tools = page.getByRole('group', { name: 'Tools' });
	const outline = page.getByRole('region', { name: 'Outline' });
	const settled = (name: string) =>
		outline
			.getByRole('region', { name: 'Settlements' })
			.getByRole('button', { name: new RegExp(`^${name}`) });
	const roads = outline.getByRole('region', { name: 'Routes' });
	const holt = { x: cx + HOLT_PX.x, y: cy + HOLT_PX.y };
	const wick = { x: cx + WICK_PX.x, y: cy + WICK_PX.y };

	// Two settlements for a road to run between.
	await page.keyboard.press('s');
	for (const [name, at] of [
		['Holt', holt],
		['Wick', wick],
	] as const) {
		await page.mouse.click(at.x, at.y);
		await expect(page.getByRole('textbox', { name: 'Name this village' })).toBeFocused();
		await page.keyboard.type(name);
		await page.keyboard.press('Enter');
		await expect(settled(name)).toBeVisible();
	}
	await expectMapCurrent(canvas);

	// The Road tool's key takes it up. It works with the brush, and what it draws is chosen in
	// the options bar.
	await page.keyboard.press('d');
	await expect(tools.getByRole('radio', { name: 'Route', exact: true })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Larger brush' })).toBeVisible();
	const kinds = page.getByRole('group', { name: 'What to draw' });
	await expect(kinds.getByRole('radio', { name: 'Road', exact: true })).toBeChecked();

	// The brush says what a stroke begun there would run from, and what it would end on.
	const before = await revision(canvas);
	await page.mouse.move(holt.x + 1, holt.y);
	await page.mouse.move(holt.x, holt.y);
	await expect(cue).toHaveText('Road from Holt');
	await page.mouse.down();
	await page.mouse.move(cx, cy - 10, { steps: 5 });
	await expect(cue).toHaveCount(0);
	await page.mouse.move(wick.x, wick.y, { steps: 5 });
	await expect(cue).toHaveText('Road to Wick');
	await page.mouse.up();
	await expect.poll(() => revision(canvas)).toBe(before + 1);
	await expectMapCurrent(canvas);
	// One change to the world, and none to the land.
	await expect(canvas).toHaveAttribute('data-op-count', '1');

	// It is listed after the names, by what it runs between, with what it is and how long.
	const road = roads.getByRole('button', { name: /^Holt to Wick/ });
	await expect(road).toContainText(/Road, [\d,.]+ km/);

	// A trail, by its number key, drawn up to the road: it joins the road where the brush is
	// let go on it, and is told by that road, as the settlements the road runs between name it.
	await page.keyboard.press('2');
	await expect(kinds.getByRole('radio', { name: 'Trail' })).toBeChecked();
	await page.mouse.move(cx, cy + TRAIL_FROM_PX);
	await page.mouse.down();
	await page.mouse.move(cx, cy + 4, { steps: 8 });
	await expect(cue).toHaveText('Trail to this road');
	await page.mouse.up();
	await expect.poll(() => revision(canvas)).toBe(before + 2);
	await expectMapCurrent(canvas);
	await expect(roads.getByRole('listitem')).toHaveCount(2);
	await expect(roads.getByRole('button', { name: /^To the Holt–Wick road/ })).toContainText(
		/Trail, [\d,.]+ km/,
	);

	// The map draws both. Seen from closer, where a line is more than a pixel wide, the road
	// crosses a strip from north to south through the map's middle, the trail one from west to
	// east south of it, and the bare land beside them has no such ink.
	const zoom = ZOOM_STEP ** ZOOMS_TO_READ_A_LINE;
	const closer = async () => {
		await zoomAbout(page, { x: cx, y: cy }, ZOOMS_TO_READ_A_LINE);
		// The pointer rests on the page's header: the brush is drawn where it is, over the map.
		await page.mouse.move(box.x + 420, box.y - 24);
	};
	const middle = { x: cx - box.x, y: cy - box.y };
	const acrossRoad = { x: STRIP_PX.across, y: STRIP_PX.along };
	const acrossTrail = { x: STRIP_PX.along, y: STRIP_PX.across };
	const onTrail = { x: middle.x, y: middle.y + (TRAIL_FROM_PX / 2) * zoom };
	const bare = { x: middle.x + STRIP_PX.along * 2, y: middle.y + STRIP_PX.along * 2 };
	const inked = async (at: { x: number; y: number }, half: { x: number; y: number }) =>
		(await darkestAbout(page, canvas, at, half)).darkerBy;
	await closer();
	await expect.poll(() => inked(middle, acrossRoad)).toBeGreaterThan(ROAD_DARKER_BY);
	await expect.poll(() => inked(onTrail, acrossTrail)).toBeGreaterThan(ROAD_DARKER_BY);
	expect(await inked(bare, acrossRoad)).toBeLessThan(ROAD_DARKER_BY);

	// With Select the pointer says what the road is, where its line is drawn, and a click
	// selects it. Delete takes it off the map as one change, and one undo brings it back.
	await page.keyboard.press('v');
	const west = { x: middle.x - STRIP_PX.along, y: middle.y };
	const line = await darkestAbout(page, canvas, west, acrossRoad);
	expect(line.darkerBy).toBeGreaterThan(ROAD_DARKER_BY);
	await page.mouse.move(box.x + line.x + 1, box.y + line.y);
	await page.mouse.move(box.x + line.x, box.y + line.y);
	await expect(cue).toHaveText(/^Holt to Wick, road, [\d,.]+ km$/);
	await page.mouse.click(box.x + line.x, box.y + line.y);
	await expect(road).toHaveAttribute('aria-current', 'true');
	await page.keyboard.press('Delete');
	await expect(road).toHaveCount(0);
	await expect(roads.getByRole('listitem')).toHaveCount(1);
	await expect.poll(() => revision(canvas)).toBe(before + 3);
	await expectMapCurrent(canvas);
	// West of where the trail came up to it, nothing is left of its line.
	await page.mouse.move(box.x + 420, box.y - 24);
	await expect.poll(() => inked(west, acrossRoad)).toBeLessThan(ROAD_DARKER_BY);
	await page.keyboard.press('ControlOrMeta+z');
	await expect(road).toBeVisible();
	await expectMapCurrent(canvas);
	await expect.poll(() => inked(west, acrossRoad)).toBeGreaterThan(ROAD_DARKER_BY);

	// Both are kept across a reload, the road still told by its settlements, and drawn again.
	await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');
	await page.reload();
	const reloaded = page.getByRole('application', { name: 'Map canvas' });
	await expectMapCurrent(reloaded);
	await page.keyboard.press('v');
	await expect(settled('Holt')).toBeVisible();
	const kept = page
		.getByRole('region', { name: 'Outline' })
		.getByRole('region', { name: 'Routes' });
	await expect(kept.getByRole('listitem')).toHaveCount(2);
	await expect(kept.getByRole('button', { name: /^Holt to Wick/ })).toContainText(
		/Road, [\d,.]+ km/,
	);
	await closer();
	await expect
		.poll(async () => (await darkestAbout(page, reloaded, middle, acrossRoad)).darkerBy)
		.toBeGreaterThan(ROAD_DARKER_BY);

	// The road is named from its row: it is told by its name from then on, and the trail that
	// joins it by that name too.
	await page.keyboard.press('ControlOrMeta+0');
	const named = kept.getByRole('button', { name: /^Holt to Wick/ });
	await named.hover();
	await kept.getByRole('button', { name: 'Name the road: Holt to Wick' }).click();
	await expect(page.getByRole('textbox', { name: 'Name this road' })).toBeFocused();
	await page.keyboard.type("The King's Road");
	await page.keyboard.press('Enter');
	await expect(kept.getByRole('button', { name: /^The King's Road/ })).toContainText(
		/Road, [\d,.]+ km/,
	);
	await expect(kept.getByRole('button', { name: /^To The King's Road/ })).toContainText(
		/Trail, [\d,.]+ km/,
	);
	await expectMapCurrent(reloaded);
});
