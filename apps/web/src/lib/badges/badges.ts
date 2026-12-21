// Badges on a profile (PLAN D135): pixel tiles earned by what a person does, each kind in four
// levels. A level's tile is the same on every kind (clay, studded ember, cobalt under a gem, gold
// under a crown), and its scene grows with it. The art is drawn by `docs/brand/pixel/profile_badges.py`.

export const BADGE_KINDS = ['karma', 'listed', 'favorite', 'coeditors'] as const;
export type BadgeKind = (typeof BADGE_KINDS)[number];

export const BADGE_LEVELS = [1, 2, 3, 4] as const;
export type BadgeLevel = (typeof BADGE_LEVELS)[number];

interface Level {
	name: string;
	/** What earns it, the count its kind is measured by reaching this. */
	threshold: number;
}

interface Kind {
	levels: Record<BadgeLevel, Level>;
	/** How a level is earned, as its tooltip says it. */
	earnedBy: (threshold: number) => string;
}

const count = (n: number, one: string, many: string) =>
	`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export const BADGES: Record<BadgeKind, Kind> = {
	karma: {
		levels: {
			1: { name: 'Kindling', threshold: 10 },
			2: { name: 'Ember', threshold: 100 },
			3: { name: 'Blaze', threshold: 500 },
			4: { name: 'Kiln', threshold: 1000 },
		},
		earnedBy: (n) => `${count(n, 'karma', 'karma')} from the votes on listed worlds`,
	},
	listed: {
		levels: {
			1: { name: 'Landfall', threshold: 1 },
			2: { name: 'Archipelago', threshold: 5 },
			3: { name: 'Continent', threshold: 15 },
			4: { name: 'Atlas', threshold: 30 },
		},
		earnedBy: (n) => `${count(n, 'world', 'worlds')} listed in the gallery`,
	},
	favorite: {
		levels: {
			1: { name: 'Framed', threshold: 10 },
			2: { name: 'Exhibited', threshold: 50 },
			3: { name: 'Gilded', threshold: 100 },
			4: { name: 'Masterwork', threshold: 250 },
		},
		earnedBy: (n) => `A listed world with ${count(n, 'vote', 'votes')}`,
	},
	coeditors: {
		levels: {
			1: { name: 'Pair', threshold: 1 },
			2: { name: 'Party', threshold: 3 },
			3: { name: 'Crew', threshold: 5 },
			4: { name: 'Guild', threshold: 10 },
		},
		earnedBy: (n) => `Edited listed worlds with ${count(n, 'other person', 'other people')}`,
	},
};

const PICTURES = import.meta.glob<string>('../assets/badges/*.png', {
	eager: true,
	query: '?url',
	import: 'default',
});

export interface Badge {
	kind: BadgeKind | 'founder';
	/** None on a badge of one level only. */
	level?: BadgeLevel;
	name: string;
	earnedBy: string;
	picture: string;
}

export function badgeOf(kind: BadgeKind, level: BadgeLevel): Badge {
	const { levels, earnedBy } = BADGES[kind];
	const picture = pictureOf(`${kind}-${level}`);
	return {
		kind,
		level,
		name: levels[level].name,
		earnedBy: earnedBy(levels[level].threshold),
		picture,
	};
}

function pictureOf(file: string): string {
	const picture = PICTURES[`../assets/badges/${file}.png`];
	if (!picture) throw new Error(`No badge picture ${file}`);
	return picture;
}

/** The badge of MapKiln's early supporters: one of its kind, in no level, and given to no one yet. */
export const FOUNDER_BADGE: Badge = {
	kind: 'founder',
	name: 'Founder',
	earnedBy: 'An early supporter of MapKiln',
	picture: pictureOf('founder'),
};

/** What a profile is measured by, kind by kind. */
export type BadgeCounts = Record<BadgeKind, number>;

/** The badges a profile has earned: each kind at the highest level its count reaches, and no kind it has not. */
export function earnedBadges(counts: BadgeCounts): Badge[] {
	return BADGE_KINDS.flatMap((kind) => {
		const reached = BADGE_LEVELS.filter(
			(level) => counts[kind] >= BADGES[kind].levels[level].threshold,
		);
		const level = reached.at(-1);
		return level ? [badgeOf(kind, level)] : [];
	});
}
