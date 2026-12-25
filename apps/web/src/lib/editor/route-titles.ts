// What a road is told by: its own name, where it has one, or else where each of its ends leads,
// as people name roads, by the towns they go to. An end at a settlement is that settlement. An
// end on another road is that road, by its own name, by the towns at its own ends, or else by
// the nearest towns it leads on to through the roads it meets: a trail from Holt that joins a
// road to Wick is "Holt to the Wick road", with up to `MOST_JOINS` roads without towns between.
import type { RouteEnd, RouteFeature } from '@map/engine';
import { capitalized, routeTitle } from './names';
import { type DistanceUnits, formatDistance } from './scale';

/** A road is known by this many of the towns it leads to at most: as a signpost shows the next. */
const MOST_NAMES = 2;
/** Between two towns a road is known by: "the Ash–Wick road". */
const BETWEEN_NAMES = '–';
/**
 * A road is looked through this many joins at most for the towns it leads to: a signpost names
 * the places a few junctions on, not those a dozen roads away. It bounds the look too, on a
 * network of many roads and few towns, where every look would cross most of the network.
 */
const MOST_JOINS = 8;
const NONE = -1;

export interface RouteTitling {
	/** The name of a point feature or a road, by its entity's id, if it still has one. */
	nameOf(entityId: string): string | undefined;
	/** What a route of a class is called in a sentence: "road", "trail". */
	nounOf(classId: string): string;
}

/**
 * Each route's title by its id, for every route whose ends lead anywhere named. Worked out for
 * all routes at once, over the roads as numbers: what roads meet is read once, and a road is
 * looked through only as far as the first roads beyond it that have towns.
 */
export function routeTitles(
	routes: readonly RouteFeature[],
	{ nameOf, nounOf }: RouteTitling,
): Map<string, string> {
	const count = routes.length;
	const indexOf = new Map(routes.map(({ id }, index) => [id, index]));
	const pointName = (end: RouteEnd | undefined) =>
		end !== undefined && 'point' in end ? nameOf(end.point) : undefined;
	const towns = routes.map(({ from, to }) => {
		const named = [pointName(from), pointName(to)].filter((name) => name !== undefined);
		return [...new Set(named)];
	});
	const joined = (end: RouteEnd | undefined) =>
		end !== undefined && 'route' in end ? (indexOf.get(end.route) ?? NONE) : NONE;
	const ownName = (road: number) => {
		const entityId = routes[road]?.entityId;
		return entityId === undefined ? undefined : nameOf(entityId);
	};
	const meets = meetings(routes, joined);
	const reachesTowns = componentsWithTowns(meets, towns);
	/** Each road's mark from the latest look through the roads that passed it. */
	const seen = new Int32Array(count);
	const queue = new Int32Array(count);
	let looks = 0;

	/** The towns a road leads to, seen from another that meets it: never back through that one. */
	const leadOf = (road: number, from: number): string[] => {
		const own = towns[road] ?? [];
		if (own.length > 0 || !reachesTowns[road]) return own;
		// Breadth first, a ring of roads at a time, so the towns found are the fewest joins away.
		looks += 1;
		const stamp = looks;
		seen[road] = stamp;
		seen[from] = stamp;
		let head = 0;
		let tail = 0;
		queue[tail++] = road;
		for (let joins = 1; joins <= MOST_JOINS && head < tail; joins++) {
			const ringEnd = tail;
			const found: string[] = [];
			for (; head < ringEnd; head++) {
				const at = queue[head] ?? 0;
				for (let k = meets.start[at] ?? 0; k < (meets.start[at + 1] ?? 0); k++) {
					const next = meets.to[k] ?? 0;
					if (seen[next] === stamp) continue;
					seen[next] = stamp;
					queue[tail++] = next;
					for (const town of towns[next] ?? []) if (!found.includes(town)) found.push(town);
				}
			}
			if (found.length > 0) return found.slice(0, MOST_NAMES);
		}
		return [];
	};

	/** What an end leads to, as a road's title tells it. */
	const endTitle = (end: RouteEnd | undefined, self: number): string | undefined => {
		if (end === undefined) return undefined;
		if ('point' in end) return nameOf(end.point);
		const road = joined(end);
		if (road === NONE || road === self) return undefined;
		const named = ownName(road);
		if (named !== undefined) return named;
		const lead = leadOf(road, self);
		const meetsRoad = routes[road];
		return lead.length > 0 && meetsRoad
			? `the ${lead.join(BETWEEN_NAMES)} ${nounOf(meetsRoad.classId)}`
			: undefined;
	};

	const titles = new Map<string, string>();
	routes.forEach(({ id, from, to }, self) => {
		const named = ownName(self);
		if (named !== undefined) {
			titles.set(id, named);
			return;
		}
		const first = endTitle(from, self);
		const last = endTitle(to, self);
		// A loop off one road, or from one town and back, is told by that one.
		const title = routeTitle(first, last === first ? undefined : last);
		if (title !== undefined) titles.set(id, capitalized(title));
	});
	return titles;
}

/** Which roads meet which, either way round: the roads each meets, in the order of the list. */
function meetings(
	routes: readonly RouteFeature[],
	joined: (end: RouteEnd | undefined) => number,
): { start: Int32Array; to: Int32Array } {
	const pairs: number[] = [];
	routes.forEach(({ from, to }, road) => {
		for (const end of [from, to]) {
			const other = joined(end);
			if (other !== NONE && other !== road) pairs.push(road, other);
		}
	});
	const start = new Int32Array(routes.length + 1);
	for (const road of pairs) start[road + 1] = (start[road + 1] ?? 0) + 1;
	for (let road = 0; road < routes.length; road++) {
		start[road + 1] = (start[road + 1] ?? 0) + (start[road] ?? 0);
	}
	const filled = Int32Array.from(start);
	const to = new Int32Array(pairs.length);
	const add = (road: number, other: number) => {
		const slot = filled[road] ?? 0;
		to[slot] = other;
		filled[road] = slot + 1;
	};
	for (let k = 0; k < pairs.length; k += 2) {
		add(pairs[k] ?? 0, pairs[k + 1] ?? 0);
		add(pairs[k + 1] ?? 0, pairs[k] ?? 0);
	}
	for (let road = 0; road < routes.length; road++) {
		to.subarray(start[road] ?? 0, start[road + 1] ?? 0).sort();
	}
	return { start, to };
}

/**
 * For each road, whether any road it is joined to however far, itself included, has a town:
 * where none does, there is nothing to look through for.
 */
function componentsWithTowns(
	{ start, to }: { start: Int32Array; to: Int32Array },
	towns: readonly string[][],
): Uint8Array {
	const count = towns.length;
	const reaches = new Uint8Array(count);
	const component = new Int32Array(count).fill(NONE);
	const stack = new Int32Array(count);
	for (let root = 0; root < count; root++) {
		if (component[root] !== NONE) continue;
		let size = 0;
		let named = false;
		const members: number[] = [];
		stack[size++] = root;
		component[root] = root;
		while (size > 0) {
			const at = stack[--size] ?? 0;
			members.push(at);
			named ||= (towns[at]?.length ?? 0) > 0;
			for (let k = start[at] ?? 0; k < (start[at + 1] ?? 0); k++) {
				const next = to[k] ?? 0;
				if (component[next] !== NONE) continue;
				component[next] = root;
				stack[size++] = next;
			}
		}
		if (named) for (const member of members) reaches[member] = 1;
	}
	return reaches;
}

/** A route in words: what it is called, then what it is and how long, or only how long where it has no title. */
export function routeWords(
	{
		title,
		label,
		noun,
		lengthM,
	}: { title?: string; label: string; noun: string; lengthM?: number },
	units: DistanceUnits,
): { text: string; note?: string } {
	const length = lengthM === undefined ? undefined : formatDistance(lengthM, units);
	if (title === undefined)
		return { text: label, ...(length === undefined ? {} : { note: length }) };
	return { text: title, note: length === undefined ? noun : `${noun}, ${length}` };
}
