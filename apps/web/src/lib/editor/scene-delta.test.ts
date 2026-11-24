import { deriveMap } from '@map/engine';
import {
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from '@map/engine/fixtures';
import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { SceneReceiver, SceneSender } from './scene-delta';

const world = archipelagoWorld();
const derive = (layers = world, settings: Record<string, number> = {}) =>
	deriveMap({
		layers,
		settings,
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	});
const [first, ...rest] = world.cover;
if (!first) throw new Error('the fixture has cover');

/** Everything that would cross to the page, as the structured clone it crosses by. */
const sent = <T>(value: T): T => structuredClone(value);

describe('scene delta', { timeout: 30_000 }, () => {
	const whole = derive();
	const edited = derive({ ...world, cover: rest });

	it('restores exactly the scene that was derived, first whole, then from what changed', () => {
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		expect(receiver.restore(sent(sender.shrink(whole)))).toEqual(whole);
		expect(receiver.restore(sent(sender.shrink(edited)))).toEqual(edited);
		expect(receiver.restore(sent(sender.shrink(whole)))).toEqual(whole);
	});

	it('sends a scene whole the first time, and only what changed after that', () => {
		const sender = new SceneSender();
		const all = sender.shrink(whole);
		expect(all.scene.items.every((item) => 'kind' in item)).toBe(true);
		const next = sender.shrink(edited);
		const resent = next.scene.items.filter((item) => 'kind' in item);
		expect(resent.length).toBeGreaterThan(0);
		expect(resent.length).toBeLessThan(next.scene.items.length / 2);
		// The coastline did not change, so neither did the sea; nor did the ground the rain falls on.
		expect(next.scene.sea).toEqual({ held: true, id: 'sea' });
		expect(next.scene.moisture).toEqual({ held: true, id: 'moisture' });
	});

	it('keeps the very same tile on the page when it did not change', () => {
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		const before = receiver.restore(sent(sender.shrink(whole))).scene.items;
		const after = receiver.restore(sent(sender.shrink(edited))).scene.items;
		const kept = after.filter((item) => before.includes(item));
		expect(kept.length).toBeGreaterThan(after.length / 2);
	});

	it('sends how wet the land is again when the weather changes, and the tiles it leaves alone by name', () => {
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		receiver.restore(sent(sender.shrink(whole)));
		const windy = derive(world, { 'weather.windFrom': 90 });
		const next = sender.shrink(windy);
		expect(next.scene.moisture).toEqual(windy.scene.moisture);
		expect(next.scene.sea).toEqual({ held: true, id: 'sea' });
		expect(receiver.restore(sent(next))).toEqual(windy);
	});

	it('refuses a tile it was never sent', () => {
		const sender = new SceneSender();
		sender.shrink(whole);
		expect(() => new SceneReceiver().restore(sender.shrink(whole))).toThrow();
	});
});
