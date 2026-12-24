// What named things are called in the editor: a thing by its class in the world's content
// pack, a type of thing by the group the outline lists it under.
import {
	LINE_KINDS,
	type LineKind,
	type NamedType,
	PAINTED_TYPES,
	type PaintedType,
	PIECE,
	POINT_KINDS,
	type PointKind,
	SEEDED_TYPES,
	type SeededType,
	type Thing,
} from '@map/engine';
import type { ContentPack } from '@map/packs';

/** Whether a type of thing is named by a seed: the name can then be pointed at another of its kind. */
export function isSeeded(type: NamedType): type is SeededType {
	return SEEDED_TYPES.some((seeded) => seeded === type);
}

/** Whether a type of thing is painted for its name: its name stands on the ground painted for it. */
export function isPainted(type: NamedType): type is PaintedType {
	return PAINTED_TYPES.some((painted) => painted === type);
}

/**
 * Whether a thing goes from the map with its name: one painted, put, drawn or stood there for its name. A name
 * held by a seed goes alone, and the land, the forest or the river it named stays.
 */
export function goesWithName(type: NamedType): boolean {
	return !isSeeded(type);
}

/** Whether a type of thing is put on the map at a point for its name: a settlement, a site. */
export function isPoint(type: NamedType): type is PointKind {
	return POINT_KINDS.some((kind) => kind === type);
}

/**
 * Whether a type of thing is an area whose name is set across it (PLAN D83): the land, water,
 * relief, cover, a zone or a polity. Its name is taken along to point it elsewhere, as a seed's
 * is pointed at another thing of its type and a zone's or a polity's put elsewhere on its ground.
 */
export function isArea(type: NamedType): boolean {
	return (isSeeded(type) && type !== 'watercourse') || isPainted(type);
}

/** Whether a type of thing is a line drawn on the map, named by an entity of its own: a road. */
export function isLine(type: NamedType): type is LineKind {
	return LINE_KINDS.some((kind) => kind === type);
}

/** Whether a type of thing is a piece that stands on the map (PLAN D161). */
export function isPiece(type: NamedType): type is typeof PIECE {
	return type === PIECE;
}

/** A piece as something a pointer finds: the editor finds it where it is drawn, as it does a route. */
export interface PieceThing {
	type: typeof PIECE;
	classId: string;
}

/**
 * A route as something a pointer finds. The engine, which finds what names hold on to, says
 * nothing of it, named or not: the editor finds it where its line is drawn.
 */
export interface RouteThing {
	type: 'route';
	classId: string;
}

/** What a pointer finds on the map: a thing a name may hold on to, a route drawn over it, or a piece. */
export type MapThing = Thing | RouteThing | PieceThing;

/** What a thing is called: "forest", "mountain range", "lake", "road". */
export function nounOf(content: ContentPack, thing: MapThing): string {
	switch (thing.type) {
		case 'route':
			return (
				content.routes.classes.find(({ id }) => id === thing.classId)?.noun ?? content.routes.noun
			);
		case 'piece':
			return (
				content.pieces.classes.find(({ id }) => id === thing.classId)?.noun ?? content.pieces.noun
			);
		case 'landmass':
			return content.surface.landmass;
		case 'water-body':
			return content.surface[thing.body];
		case 'watercourse':
			return content.watercourses[0]?.noun ?? NAME_GROUPS.watercourse.noun;
		case 'relief':
			return (
				content.relief.find(({ id }) => id === thing.classId)?.regionNoun ?? NAME_GROUPS.relief.noun
			);
		case 'cover-area':
			return (
				content.cover.find(({ id }) => id === thing.classId)?.regionNoun ??
				NAME_GROUPS['cover-area'].noun
			);
		case 'zone':
			return content.zones.find(({ id }) => id === thing.classId)?.noun ?? NAME_GROUPS.zone.noun;
		case 'polity':
			return (
				content.polities.find(({ id }) => id === thing.classId)?.noun ?? NAME_GROUPS.polity.noun
			);
		case 'settlement':
		case 'site':
			return (
				content.points.classes.find(({ id }) => id === thing.classId)?.noun ??
				NAME_GROUPS[thing.type].noun
			);
	}
}

export interface NameGroup {
	/** The heading the outline lists a type of thing under. */
	label: string;
	/** What the type is called when nothing says which class of it is meant. */
	noun: string;
}

/** The types of named thing, in the order the outline lists them. */
export const NAME_GROUPS: Record<NamedType, NameGroup> = {
	landmass: { label: 'Land', noun: 'land' },
	'water-body': { label: 'Water', noun: 'water' },
	watercourse: { label: 'Rivers', noun: 'river' },
	relief: { label: 'Relief', noun: 'relief' },
	'cover-area': { label: 'Cover', noun: 'cover' },
	zone: { label: 'Areas', noun: 'area' },
	polity: { label: 'Realms', noun: 'realm' },
	settlement: { label: 'Settlements', noun: 'settlement' },
	site: { label: 'Sites', noun: 'site' },
	route: { label: 'Routes', noun: 'route' },
	piece: { label: 'Pieces', noun: 'piece' },
};

/**
 * The heading the outline lists a type of thing under in a world: for polities, what the
 * world's content pack calls several of them.
 */
export function groupLabel(type: NamedType, content: ContentPack): string {
	const [polity] = content.polities;
	if (type === PIECE) return capitalized(content.pieces.plural);
	return type === 'polity' && polity ? capitalized(polity.plural) : NAME_GROUPS[type].label;
}

/**
 * What a route is told by, having no name: the settlements it was drawn between, where it was
 * drawn from or to any.
 */
export function routeTitle(from: string | undefined, to: string | undefined): string | undefined {
	if (from !== undefined && to !== undefined) return `${from} to ${to}`;
	if (from !== undefined) return `From ${from}`;
	return to === undefined ? undefined : `To ${to}`;
}

/** With its first letter a capital, to start a line. */
export function capitalized(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
