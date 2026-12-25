import type { RouteEnd, RouteFeature } from '@map/engine';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { capitalized, routeTitle } from './names';
import { routeTitles, routeWords } from './route-titles';

const TOWNS: Record<string, string> = {
	p_holt: 'Holt',
	p_wick: 'Wick',
	p_ash: 'Ash',
	p_fen: 'Fen',
	e_kings: "The King's Road",
};
const titling = {
	nameOf: (id: string) => TOWNS[id],
	nounOf: (classId: string) => classId,
};

const at = (point: string): RouteEnd => ({ point });
const on = (route: string): RouteEnd => ({ route });
function road(id: string, from?: RouteEnd, to?: RouteEnd, classId = 'road'): RouteFeature {
	return {
		id,
		classId,
		path: new Float64Array(),
		corridorM: 0,
		...(from ? { from } : {}),
		...(to ? { to } : {}),
	};
}
const titleOf = (id: string, routes: RouteFeature[]) => routeTitles(routes, titling).get(id);

describe('a road’s title', () => {
	it('is the towns at its ends', () => {
		expect(titleOf('r', [road('r', at('p_holt'), at('p_wick'))])).toBe('Holt to Wick');
		expect(titleOf('r', [road('r', at('p_holt'))])).toBe('From Holt');
		expect(titleOf('r', [road('r', undefined, at('p_wick'))])).toBe('To Wick');
		expect(titleOf('r', [road('r')])).toBeUndefined();
	});

	it('is the road’s own name where it has one, and a road that joins it is told by that name', () => {
		const kings = { ...road('k', at('p_ash'), at('p_wick')), entityId: 'e_kings' };
		const trail = road('t', at('p_holt'), on('k'), 'trail');
		expect(titleOf('k', [kings, trail])).toBe("The King's Road");
		expect(titleOf('t', [kings, trail])).toBe("Holt to The King's Road");
		// A name that is gone leaves the road told by where it leads.
		const unnamed = { ...kings, entityId: 'e_gone' };
		expect(titleOf('k', [unnamed, trail])).toBe('Ash to Wick');
		expect(titleOf('t', [unnamed, trail])).toBe('Holt to the Ash–Wick road');
	});

	it('names a road it joins by the towns at that road’s ends', () => {
		const one = [road('r', at('p_holt'), on('w')), road('w', at('p_wick'))];
		expect(titleOf('r', one)).toBe('Holt to the Wick road');
		const two = [road('r', at('p_holt'), on('w')), road('w', at('p_ash'), at('p_wick'))];
		expect(titleOf('r', two)).toBe('Holt to the Ash–Wick road');
		// The road joined is called what it is.
		const trail = [road('r', at('p_holt'), on('w')), road('w', at('p_wick'), undefined, 'trail')];
		expect(titleOf('r', trail)).toBe('Holt to the Wick trail');
	});

	it('looks through roads without towns to the nearest towns they lead to, eight joins on at most', () => {
		const chain = [
			road('r', at('p_holt'), on('c1')),
			road('c1', undefined, on('c2')),
			road('c2', undefined, on('c3')),
			road('c3', undefined, at('p_wick')),
		];
		expect(titleOf('r', chain)).toBe('Holt to the Wick road');
		// A road is looked through eight joins at most: past that it leads nowhere it is known by.
		const links = (count: number) => [
			road('r', at('p_holt'), on('c0')),
			...Array.from({ length: count }, (_, k) =>
				road(`c${k}`, undefined, k + 1 < count ? on(`c${k + 1}`) : on('w')),
			),
			road('w', at('p_wick')),
		];
		expect(titleOf('r', links(8))).toBe('Holt to the Wick road');
		expect(titleOf('r', links(9))).toBe('From Holt');
		// The towns fewest joins away are the ones named: Ash one join on, Wick two.
		const forked = [
			road('r', at('p_holt'), on('c')),
			road('c', on('a'), on('d')),
			road('a', at('p_ash')),
			road('d', undefined, on('w')),
			road('w', at('p_wick')),
		];
		expect(titleOf('r', forked)).toBe('Holt to the Ash road');
	});

	it('names two towns at most, the first it finds', () => {
		const three = [
			road('r', at('p_holt'), on('c')),
			road('c'),
			road('a', at('p_ash'), on('c')),
			road('w', at('p_wick'), on('c')),
			road('f', at('p_fen'), on('c')),
		];
		expect(titleOf('r', three)).toBe('Holt to the Ash–Wick road');
	});

	it('never names a road by the towns it leads back to through the road being told', () => {
		// The road it joins has no towns, and goes nowhere but back to Holt by this very road.
		const back = [road('r', at('p_holt'), on('c')), road('c', undefined, undefined)];
		expect(titleOf('r', back)).toBe('From Holt');
	});

	it('says nothing of an end on a road that is gone, or of roads that lead nowhere named', () => {
		expect(titleOf('r', [road('r', at('p_holt'), on('gone'))])).toBe('From Holt');
		const ring = [
			road('r', at('p_holt'), on('a')),
			road('a', on('b'), on('b')),
			road('b', on('a'), on('a')),
		];
		expect(titleOf('r', ring)).toBe('From Holt');
		expect(titleOf('a', ring)).toBeUndefined();
	});

	it('runs from one road to another, and a loop off one road is told by that road alone', () => {
		const between = [road('r', on('a'), on('w')), road('a', at('p_ash')), road('w', at('p_wick'))];
		expect(titleOf('r', between)).toBe('The Ash road to the Wick road');
		const loop = [road('r', on('w'), on('w')), road('w', at('p_wick'))];
		expect(titleOf('r', loop)).toBe('From the Wick road');
	});

	it('is what a plain search of the roads says, however they are joined', () => {
		const ids = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7'];
		const end = fc.oneof(
			fc.constant(undefined),
			fc.constantFrom(...Object.keys(TOWNS), 'p_unnamed').map(at),
			fc.constantFrom(...ids, 'gone').map(on),
		);
		const network = fc
			.array(fc.record({ from: end, to: end, trail: fc.boolean() }), { minLength: 1, maxLength: 8 })
			.map((ends) =>
				ends.map(({ from, to, trail }, k) =>
					road(ids[k] ?? 'r', from, to, trail ? 'trail' : 'road'),
				),
			);
		fc.assert(
			fc.property(network, (routes) => {
				const titles = routeTitles(routes, titling);
				for (const route of routes) expect(titles.get(route.id)).toBe(plainTitle(route, routes));
			}),
			{ numRuns: 2_000 },
		);
	});
});

/** The same titles worked out the plain way: a search from scratch for every end, with sets. */
function plainTitle(route: RouteFeature, routes: readonly RouteFeature[]): string | undefined {
	const byId = new Map(routes.map((each) => [each.id, each]));
	const townsOf = (each: RouteFeature) => {
		const names: string[] = [];
		for (const end of [each.from, each.to]) {
			const name = end && 'point' in end ? TOWNS[end.point] : undefined;
			if (name !== undefined && !names.includes(name)) names.push(name);
		}
		return names;
	};
	const neighbors = (each: RouteFeature) => {
		const found: RouteFeature[] = [];
		for (const other of routes) {
			if (other === each) continue;
			const joins = (a: RouteFeature, b: RouteFeature) =>
				[a.from, a.to].filter((end) => end && 'route' in end && end.route === b.id).length;
			for (let k = 0; k < joins(each, other) + joins(other, each); k++) found.push(other);
		}
		// In the order the fast search meets them: by where each meeting is listed.
		return found;
	};
	const endTitle = (end: RouteEnd | undefined): string | undefined => {
		if (end === undefined) return undefined;
		if ('point' in end) return TOWNS[end.point];
		const joined = byId.get(end.route);
		if (!joined || joined === route) return undefined;
		let names = townsOf(joined);
		if (names.length === 0) {
			const seen = new Set([route, joined]);
			let ring = [joined];
			for (let joins = 1; joins <= 8 && ring.length > 0 && names.length === 0; joins++) {
				const next: RouteFeature[] = [];
				for (const each of ring) {
					for (const other of neighbors(each)) {
						if (seen.has(other)) continue;
						seen.add(other);
						next.push(other);
						for (const town of townsOf(other)) if (!names.includes(town)) names.push(town);
					}
				}
				ring = next;
			}
			names = names.slice(0, 2);
		}
		return names.length > 0 ? `the ${names.join('–')} ${joined.classId}` : undefined;
	};
	const first = endTitle(route.from);
	const last = endTitle(route.to);
	const title = routeTitle(first, last === first ? undefined : last);
	return title === undefined ? undefined : capitalized(title);
}

describe('a route in words', () => {
	const road = { label: 'Road', noun: 'road' };

	it('is its title, then what it is and how long', () => {
		expect(routeWords({ ...road, title: 'Holt to Wick', lengthM: 120_000 }, 'km')).toEqual({
			text: 'Holt to Wick',
			note: 'road, 120 km',
		});
		expect(routeWords({ ...road, title: 'Holt to Wick' }, 'km').note).toBe('road');
	});

	it('is what it is and how long where it leads nowhere named', () => {
		expect(routeWords({ ...road, lengthM: 120_000 }, 'km')).toEqual({
			text: 'Road',
			note: '120 km',
		});
		expect(routeWords(road, 'km')).toEqual({ text: 'Road' });
	});
});
