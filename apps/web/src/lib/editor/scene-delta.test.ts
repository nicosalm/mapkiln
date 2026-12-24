import { deriveMap } from '@map/engine';
import {
	archipelagoRoutes,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	scatteredPieces,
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
		expect(next.scene.climate).toEqual({ held: true, id: 'climate' });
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
		expect(next.scene.climate).toEqual(windy.scene.climate);
		expect(next.scene.sea).toEqual({ held: true, id: 'sea' });
		expect(receiver.restore(sent(next))).toEqual(windy);
	});

	it('refuses a tile it was never sent', () => {
		const sender = new SceneSender();
		sender.shrink(whole);
		expect(() => new SceneReceiver().restore(sender.shrink(whole))).toThrow();
	});
});

describe('scene delta, of what is drawn over the surface', { timeout: 60_000 }, () => {
	const settled = archipelagoSettlements();
	const routes = archipelagoRoutes();
	const input = {
		layers: world,
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	};
	const roaded = deriveMap({ ...input, points: settled, routes });
	/** One road fewer: its line and its bridges are gone, and nothing else is another. */
	const [gone, ...kept] = routes;
	const fewer = deriveMap({ ...input, points: settled, routes: kept });
	const named = (items: readonly object[] | undefined) =>
		(items ?? []).filter((item) => 'held' in item).length;

	it('restores exactly the lines and the marks that were derived, whole and then from what changed', () => {
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		expect(roaded.scene.lines?.length).toBeGreaterThan(0);
		expect(receiver.restore(sent(sender.shrink(roaded)))).toEqual(roaded);
		expect(receiver.restore(sent(sender.shrink(fewer)))).toEqual(fewer);
		expect(receiver.restore(sent(sender.shrink(roaded)))).toEqual(roaded);
		// A scene with none of either lists none: nothing is left of what the page held.
		const bare = deriveMap(input);
		expect(bare.scene.lines).toBeUndefined();
		expect(receiver.restore(sent(sender.shrink(bare)))).toEqual(bare);
	});

	it('sends every line and mark the first time, and after that only those that are another', () => {
		const sender = new SceneSender();
		const first = sender.shrink(roaded);
		expect([named(first.scene.lines), named(first.scene.marks)]).toEqual([0, 0]);
		// The very same scene again: every one of them crosses by its name.
		const again = sender.shrink(roaded);
		expect(named(again.scene.lines)).toBe(roaded.scene.lines?.length);
		expect(named(again.scene.marks)).toBe(roaded.scene.marks?.length);
		// With a road gone, what is left crosses by name; put back, that road alone is sent.
		const less = sender.shrink(fewer);
		expect(named(less.scene.lines)).toBe(fewer.scene.lines?.length);
		expect(named(less.scene.marks)).toBe(fewer.scene.marks?.length);
		const back = sender.shrink(roaded);
		const resent = (back.scene.lines ?? []).filter((line) => !('held' in line));
		expect(resent.length).toBeGreaterThan(0);
		expect(resent.every((line) => 'provenance' in line && line.provenance[0] === gone?.id)).toBe(
			true,
		);
	});

	it('keeps the very same line and mark on the page when it did not change', () => {
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		const before = receiver.restore(sent(sender.shrink(roaded))).scene;
		const after = receiver.restore(sent(sender.shrink(roaded))).scene;
		expect(after.lines?.every((line, k) => line === before.lines?.[k])).toBe(true);
		expect(after.marks?.every((mark, k) => mark === before.marks?.[k])).toBe(true);
	});

	it('sends a piece that was carried off, and the pieces that stand as they did by name', () => {
		const pieces = scatteredPieces(10, []);
		const [first, ...others] = pieces;
		if (!first) throw new Error('the fixture has pieces');
		const stood = deriveMap({ ...input, pieces });
		const carried = deriveMap({
			...input,
			pieces: [{ ...first, x: first.x + 900_000 }, ...others],
		});
		const sender = new SceneSender();
		const receiver = new SceneReceiver();
		const before = receiver.restore(sent(sender.shrink(stood)));
		expect(before).toEqual(stood);
		const next = sender.shrink(carried);
		const sentWhole = (next.scene.pieces ?? []).flatMap((piece) =>
			'held' in piece ? [] : piece.provenance,
		);
		expect(sentWhole).toContain(first.id);
		expect(named(next.scene.pieces)).toBeGreaterThan(0);
		const after = receiver.restore(sent(next));
		expect(after).toEqual(carried);
		const kept = after.scene.pieces?.filter((piece) => before.scene.pieces?.includes(piece));
		expect(kept).toHaveLength(named(next.scene.pieces));
	});

	it('refuses a line it was never sent', () => {
		const sender = new SceneSender();
		sender.shrink(roaded);
		expect(() => new SceneReceiver().restore(sender.shrink(roaded))).toThrow();
	});
});
