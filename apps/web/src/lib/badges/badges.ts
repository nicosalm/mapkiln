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
	/** What its figures count. It is never one alone: a next level takes three or more, and the highest at least ten. */
	unit: string;
	/** What earns it, as its tooltip says it. */
	earnedBy: string;
}

export const BADGES: Record<BadgeKind, Kind> = {
	karma: {
		levels: {
			1: { name: 'Kindling', threshold: 10 },
			2: { name: 'Ember', threshold: 100 },
			3: { name: 'Blaze', threshold: 500 },
			4: { name: 'Kiln', threshold: 1000 },
		},
		unit: 'karma',
		earnedBy: 'Votes on all listed worlds',
	},
	listed: {
		levels: {
			1: { name: 'Landfall', threshold: 1 },
			2: { name: 'Archipelago', threshold: 5 },
			3: { name: 'Continent', threshold: 15 },
			4: { name: 'Atlas', threshold: 30 },
		},
		unit: 'worlds',
		earnedBy: 'Worlds listed in the gallery',
	},
	favorite: {
		levels: {
			1: { name: 'Framed', threshold: 10 },
			2: { name: 'Exhibited', threshold: 50 },
			3: { name: 'Gilded', threshold: 100 },
			4: { name: 'Masterwork', threshold: 250 },
		},
		unit: 'votes',
		earnedBy: 'Votes on the most voted world',
	},
	coeditors: {
		levels: {
			1: { name: 'Pair', threshold: 1 },
			2: { name: 'Party', threshold: 3 },
			3: { name: 'Crew', threshold: 5 },
			4: { name: 'Guild', threshold: 10 },
		},
		unit: 'co-editors',
		earnedBy: 'Other editors of listed worlds',
	},
};

const PICTURES = import.meta.glob<string>('../assets/badges/*.png', {
	eager: true,
	query: '?url',
	import: 'default',
});

/** How far a badge has come: the count its kind is measured by, and what the next level takes, if there is one. */
export interface BadgeProgress {
	count: number;
	next?: number;
	unit: string;
}

export interface Badge {
	kind: BadgeKind | 'founder';
	/** None on a badge of one level only. */
	level?: BadgeLevel;
	name: string;
	earnedBy: string;
	picture: string;
	/** None on a badge that counts nothing. */
	progress?: BadgeProgress;
}

/** The badge of a kind at the level a count has reached. */
export function badgeOf(kind: BadgeKind, level: BadgeLevel, count: number): Badge {
	const { levels, unit, earnedBy } = BADGES[kind];
	const next = BADGE_LEVELS.find((higher) => higher > level);
	return {
		kind,
		level,
		name: levels[level].name,
		earnedBy,
		picture: pictureOf(`${kind}-${level}`),
		progress: { count, unit, ...(next ? { next: levels[next].threshold } : {}) },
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
		return level ? [badgeOf(kind, level, counts[kind])] : [];
	});
}
