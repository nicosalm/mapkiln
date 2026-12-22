import { fantasyPack, inkStyle } from '@map/packs';
import type { LineItem } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { type DeriveInput, deriveMap } from './derive';
import {
	archipelagoRoutes,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { routeAfloatLineId, routeLineId } from './route-items';

describe('a railroad', () => {
	/** The fixture's road from the capital to the city, which crosses the lake, laid as a railroad beside the road it was. */
	const [toCity] = archipelagoRoutes();
	if (!toCity) throw new Error('the fixture has a road to the city');
	const rails = { ...toCity, id: 'rails', classId: 'railroad' };
	const input: DeriveInput = {
		layers: archipelagoWorld(),
		points: archipelagoSettlements(),
		routes: [toCity, rails],
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	};
	const { scene } = deriveMap(input);
	const lineOf = (id: string): LineItem | undefined => scene.lines?.find((line) => line.id === id);

	it('is drawn with ties across it over land, sized as the style says, and a road with none', () => {
		const ties = inkStyle.routes.railroad?.ties;
		if (!ties) throw new Error('the style ties a railroad');
		expect(lineOf(routeLineId(rails.id))?.look.ties).toEqual({
			everyM: ties.everyMm * FIXTURE_METERS_PER_MM,
			lengthM: ties.lengthMm * FIXTURE_METERS_PER_MM,
			widthM: ties.widthMm * FIXTURE_METERS_PER_MM,
		});
		expect(lineOf(routeLineId(toCity.id))?.look.ties).toBeUndefined();
	});

	it('runs in dashes with no ties over the water it crosses', () => {
		const afloat = lineOf(routeAfloatLineId(rails.id));
		expect(afloat?.runs.length).toBeGreaterThan(0);
		expect(afloat?.look.dashM).toBeDefined();
		expect(afloat?.look.ties).toBeUndefined();
	});
});
