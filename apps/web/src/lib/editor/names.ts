// What named things are called in the editor: a thing by its class in the world's content
// pack, a type of thing by the group the outline lists it under.
import {
	type NamedType,
	PAINTED_TYPES,
	type PaintedType,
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

/** What a thing is called: "forest", "mountain range", "lake". */
export function nounOf(content: ContentPack, thing: Thing): string {
	switch (thing.type) {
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
};

/**
 * The heading the outline lists a type of thing under in a world: for polities, what the
 * world's content pack calls several of them.
 */
export function groupLabel(type: NamedType, content: ContentPack): string {
	const [polity] = content.polities;
	return type === 'polity' && polity ? capitalized(polity.plural) : NAME_GROUPS[type].label;
}

/** With its first letter a capital, to start a line. */
export function capitalized(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
