import { describe, expect, it } from 'vitest';
import { fantasyPack } from './fantasy';
import { routeGenerator } from './routes';
import { terrainGenerator } from './terrain';

describe('the routes a pack offers', () => {
	const { classes } = fantasyPack.routes;

	it('have ids, names and nouns of their own', () => {
		expect(classes.length).toBeGreaterThan(0);
		for (const key of ['id', 'label', 'noun'] as const) {
			expect(new Set(classes.map((cls) => cls[key])).size).toBe(classes.length);
		}
		expect(fantasyPack.routes.label.length).toBeGreaterThan(0);
		expect(fantasyPack.routes.noun.length).toBeGreaterThan(0);
	});

	it('each name a routing profile there is', () => {
		for (const { id, profile } of classes) {
			expect(routeGenerator.profiles[profile], id).toBeDefined();
		}
	});

	it('change into another that runs over the same ground, and back', () => {
		for (const { id, profile, changesTo } of classes) {
			if (changesTo === undefined) continue;
			const other = classes.find((cls) => cls.id === changesTo);
			expect(other?.changesTo, id).toBe(id);
			const over = (named: string | undefined) => routeGenerator.profiles[named ?? '']?.over;
			expect(over(other?.profile), id).toBe(over(profile));
		}
	});
});

describe('the routing profiles', () => {
	const profiles = Object.entries(routeGenerator.profiles);

	it('make a climb, a crossing and open water each cost more than level ground', () => {
		for (const [id, profile] of profiles) {
			if (profile.over !== 'land') continue;
			expect(profile.easyGrade, id).toBeGreaterThan(0);
			// However steep, a stretch can be taken, and costs more than a level one.
			expect(profile.steepestCost, id).toBeGreaterThan(1);
			expect(Number.isFinite(profile.steepestCost), id).toBe(true);
			expect(profile.bridgeMm, id).toBeGreaterThan(0);
			expect(profile.bridgeOfWidth, id).toBeGreaterThanOrEqual(0);
			expect(profile.waterCost, id).toBeGreaterThan(1);
			// Cover is worth going round, and never as hard to cross as open water.
			expect(profile.coverCost, id).toBeGreaterThan(0);
			expect(profile.coverCost, id).toBeLessThan(profile.waterCost);
		}
	});

	it('let a trail climb more readily than a road', () => {
		const { road, trail } = routeGenerator.profiles;
		if (road?.over !== 'land' || trail?.over !== 'land') throw new Error('both run over land');
		expect(trail.easyGrade).toBeGreaterThan(road.easyGrade);
	});

	it('hold a railroad to gentler grades than a road, with dearer crossings', () => {
		const { road, railroad } = routeGenerator.profiles;
		if (road?.over !== 'land' || railroad?.over !== 'land') throw new Error('both run over land');
		expect(railroad.easyGrade).toBeLessThan(road.easyGrade);
		expect(railroad.steepestCost).toBeGreaterThan(road.steepestCost);
		expect(railroad.bridgeMm).toBeGreaterThan(road.bridgeMm);
	});

	it('keep a sea lane off the land first, then off the shore, but for the land by a harbor', () => {
		const lane = routeGenerator.profiles['sea-lane'];
		if (lane?.over !== 'water') throw new Error('a sea lane runs over water');
		// Hugging a shore costs less than going ashore, and open water least of all.
		expect(lane.shoreCost).toBeGreaterThan(0);
		expect(lane.landCost).toBeGreaterThan(1 + lane.shoreCost);
		expect(lane.harborCost).toBeGreaterThan(1);
		expect(lane.harborCost).toBeLessThan(1 + lane.shoreCost);
		// Water is tracked from the shore as far as this and no farther.
		expect(lane.clearMm).toBeLessThanOrEqual(terrainGenerator.offshoreMm);
		// A shore turns it aside sooner than its stroke holds it.
		expect(lane.shoreCost).toBeGreaterThan(lane.strayCost);
		expect(lane.easeMm).toBeGreaterThan(routeGenerator.stepMm);
		expect(lane.fitMm).toBeLessThan(lane.bowMostMm);
		expect(lane.bowOf).toBeGreaterThan(0);
	});

	it('search and draw at sizes that make a line: a step, some room, a rounding', () => {
		expect(routeGenerator.stepMm).toBeGreaterThan(0);
		expect(routeGenerator.leastCorridorMm).toBeGreaterThan(routeGenerator.stepMm);
		expect(routeGenerator.straightenWithin).toBeGreaterThanOrEqual(0);
		expect(routeGenerator.roundMm).toBeGreaterThan(0);
		expect(routeGenerator.roundPoints).toBeGreaterThanOrEqual(2);
		// A corner leaves the reach by less than it is rounded over.
		expect(routeGenerator.roundPastMm).toBeLessThan(routeGenerator.roundMm);
		expect(routeGenerator.easeMm).toBeGreaterThan(routeGenerator.stepMm);
	});

	it('wander gently, in bends far longer than they are deep', () => {
		const LONG_OF_DEEP = 5;
		expect(routeGenerator.wanderMm).toBeGreaterThan(0);
		expect(routeGenerator.wanderWavelengthMm).toBeGreaterThanOrEqual(
			routeGenerator.wanderMm * LONG_OF_DEEP,
		);
		expect(Number.isInteger(routeGenerator.wanderBends)).toBe(true);
		expect(routeGenerator.wanderBends).toBeGreaterThanOrEqual(1);
	});
});
