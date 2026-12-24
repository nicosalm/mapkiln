// What a content pack declares (DATA_MODEL §4.11). The engine sees only opaque class ids and
// the parameters here; genre lives in which classes a pack offers and what they are called.

import type { DetailFields } from './details';
import type { StarterClasses } from './starter';

export type ClassId = string;

export interface AreaClass {
	id: ClassId;
	/** Tool label, e.g. "Mountains". */
	label: string;
	/** What one connected area is called, e.g. "mountain range". */
	regionNoun: string;
	/** A one-line description for the option's tooltip. Leave it out when the label is clear without one. */
	hint?: string;
}

/**
 * Relief is elevation intent: how high the land wants to be. It rises smoothly inward from the
 * edge of what was painted, so plains turn to foothills and foothills to peaks with no step.
 */
export interface ReliefClass extends AreaClass {
	/**
	 * How high the class raises the land, from 0 (not at all) to 1 (the tallest peaks). Classes
	 * nest: a higher class rises out of every lower one, never out of a trough between them.
	 */
	level: number;
	/**
	 * A class that raises nothing may instead let the ground down by this much, inside what
	 * was painted: low ground, drawn in the style's tone for it, level with the water where it
	 * meets a shore.
	 */
	basinM?: number;
	/**
	 * Low ground that holds water: a marsh. Rivers part into threads through it, still pools lie
	 * in it, and it feeds the streams that leave it.
	 */
	holdsWater?: boolean;
	/**
	 * A class that raises nothing may instead lift the ground by this much, level on top and
	 * steep at its sides: a plateau. Other relief painted over it lies on it.
	 */
	tableM?: number;
}

/** Cover lies on the land: forest, woodland, farmland, dunes. */
export interface CoverClass extends AreaClass {
	/** What it is made of, and so how the surface shows it: trees, unless it says otherwise. */
	of?: 'fields' | 'sand';
	/** The cover thins out and stops as the land climbs to this height. */
	maxHeightM: number;
}

export interface WatercourseClass {
	id: ClassId;
	label: string;
	noun: string;
}

/**
 * A zone is an area people paint over the map (DATA_MODEL §4.3): it may lie over anything,
 * another zone included, and changes nothing under it.
 */
export interface ZoneClass {
	id: ClassId;
	/** Tool label, e.g. "Area". */
	label: string;
	/** What one zone of the class is called, e.g. "area". */
	noun: string;
}

/**
 * A polity is land held under one name (DATA_MODEL §4.2, political layers): its territory is
 * painted, no two hold the same ground, and its borders follow the rivers they are painted
 * along.
 */
export interface PolityClass {
	id: ClassId;
	/** What one is called where it is chosen, e.g. "Realm". */
	label: string;
	/** What one is called in a sentence, e.g. "realm". */
	noun: string;
	/** What several are called, e.g. "realms". */
	plural: string;
}

/**
 * A point feature is something people put on the map at a point (DATA_MODEL §4.3): a
 * settlement, where people live, or a site, any other place of note. Each has a name.
 */
export interface PointClass {
	id: ClassId;
	/** What one is called where it is chosen, e.g. "Town". */
	label: string;
	/** What one is called in a sentence, e.g. "town". */
	noun: string;
	/** The kind of feature one is kept as. */
	kind: 'settlement' | 'site';
}

/** The point features a pack has, and what the tool that puts them on the map is called. */
export interface PointClasses {
	/** What the tool is called, e.g. "Settlement". */
	label: string;
	/** What it puts on the map, in a sentence, e.g. "settlement". */
	noun: string;
	/** In the order they are offered. */
	classes: PointClass[];
}

/**
 * A route is a way people draw from one place to another (DATA_MODEL §4.3): a road, a trail,
 * a sea lane. Its class says how it finds its way, by the routing profile it names.
 */
export interface RouteClass {
	id: ClassId;
	/** What one is called where it is chosen, e.g. "Road". */
	label: string;
	/** What one is called in a sentence, e.g. "road". */
	noun: string;
	/** The routing profile its way is found by (`RouteGenerator.profiles`). */
	profile: string;
	/** A one-line description for the option's tooltip. Leave it out when the label is clear without one. */
	hint?: string;
	/** The class one is changed into, by its button and its key; none for a class that stays what it is. */
	changesTo?: ClassId;
}

/** The routes a pack has, and what the tool that draws them is called. */
export interface RouteClasses {
	/** What the tool is called, e.g. "Road". */
	label: string;
	/** What it draws, in a sentence, e.g. "road". */
	noun: string;
	/** What several are called, e.g. "roads". */
	plural: string;
	/** In the order they are offered. */
	classes: RouteClass[];
}

/** What a piece that belongs to no polity is made in: the light or the dark, as a chess set's sides are. */
export const PIECE_TONES = ['light', 'dark'] as const;
export type PieceTone = (typeof PIECE_TONES)[number];
/** What every piece of no polity is made in until it is given the other: which side one is on is not its kind's to say. */
export const DEFAULT_PIECE_TONE: PieceTone = 'light';

/** A piece is something people stand on the map and move about on it (PLAN D161): an army, a party. */
export interface PieceClass {
	id: ClassId;
	/** What one is called where it is chosen, e.g. "Army". */
	label: string;
	/** What one is called in a sentence, e.g. "army". */
	noun: string;
	/** The figure it is, by the id its art is kept under (`@map/pieces`). */
	shape: string;
}

/** The pieces a pack has, and what the tool that puts them on the map is called. */
export interface PieceClasses {
	label: string;
	noun: string;
	plural: string;
	/** The field of a piece's Details that names the polity it belongs to, whose color it takes. */
	belongsBy: string;
	/** In the order they are offered; none in a pack that has no pieces. */
	classes: PieceClass[];
}

/** What a stretch of land and a body of water are called. */
export interface SurfaceNouns {
	landmass: string;
	lake: string;
	sea: string;
}

export interface ContentPack {
	id: string;
	name: string;
	surface: SurfaceNouns;
	relief: ReliefClass[];
	cover: CoverClass[];
	watercourses: WatercourseClass[];
	zones: ZoneClass[];
	polities: PolityClass[];
	points: PointClasses;
	routes: RouteClasses;
	pieces: PieceClasses;
	/** The classes a starter continent is painted in (PLAN D94); a pack with none offers no such start. */
	starter?: StarterClasses;
	/** What each kind of named thing's Details asks (PLAN D139). */
	details: DetailFields;
}
