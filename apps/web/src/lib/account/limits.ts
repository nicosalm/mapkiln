// What Postgres holds accounts and worlds to (supabase/migrations): the lengths of names and
// descriptions, for the fields that edit them, and how long the trash keeps a world, for the
// pages that say so, and what each tier holds, for the pages that sell it. A test holds each to
// its definition in SQL.

import type { Entitlements } from './entitlements';
import type { Tier } from './plan';

export const DISPLAY_NAME_MAX_LENGTH = 50;
/** The display name of an account whose provider gave it none (`private.default_display_name()`). */
export const DEFAULT_DISPLAY_NAME = 'Mapmaker';
/** A profile's bio and website (PLAN D135; `private.bio_max_length()`, `website_max_length()`). */
export const BIO_MAX_LENGTH = 160;
export const WEBSITE_MAX_LENGTH = 200;
export const WORLD_NAME_MAX_LENGTH = 120;
export const WORLD_DESCRIPTION_MAX_LENGTH = 2000;
/** A flag's note on a world in the gallery (PLAN D86). */
export const FLAG_NOTE_MAX_LENGTH = 500;
/** Days a world stays in the trash before it is deleted for good (`private.trash_days()`). */
export const TRASH_DAYS = 30;
/**
 * A copyright notice's and a counter-notice's longer parts (the work, what infringes it, a postal
 * address) and their shorter ones (`private.notice_text_max_length()`, `notice_line_max_length()`).
 */
export const NOTICE_TEXT_MAX_LENGTH = 2000;
export const NOTICE_LINE_MAX_LENGTH = 300;
/** Standing copyright takedowns that close an account (PLAN D92; `private.strikes_to_close()`). */
export const STRIKES_TO_CLOSE = 3;
/** Business days after a counter-notice before a takedown is lifted, the least and the most (17 U.S.C. § 512(g)). */
export const COUNTER_NOTICE_WAIT = { leastBusinessDays: 10, mostBusinessDays: 14 } as const;
/** A username's length (`private.username_min_length()`, `username_max_length()`). */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 15;
/** Times a day a person may change their display name and username (`private.name_changes_per_day()`). */
export const NAME_CHANGES_PER_DAY = 5;
/** Worlds an account may make in an hour (`private.new_worlds_per_hour()`). */
export const NEW_WORLDS_PER_HOUR = 20;
/** Days an account waits from sign-up before it lists a world, and before it votes (PLAN D130). */
export const LISTING_ACCOUNT_DAYS = 3;
export const VOTING_ACCOUNT_DAYS = 1;
/** Named and restore versions a world can save in any 24 hours (`private.versions_per_world_per_day()`). */
export const VERSIONS_PER_WORLD_PER_DAY = 100;
/** Worlds an account may flag in a day (`private.flags_per_day()`). */
export const FLAGS_PER_DAY = 5;

/** Pixels in a K, as an export's size is sold. */
const PX_PER_K = 1024;

/** The largest image a plan exports, as its size is sold: "4K". Nothing where there is no limit. */
export function largestPng({ exportPngPx }: Pick<Entitlements, 'exportPngPx'>): string | undefined {
	return exportPngPx === null ? undefined : `${exportPngPx / PX_PER_K}K`;
}

/** What each tier holds, as the latest `entitlement_config` in the migrations gives it (PLAN D87). */
export const TIER_ENTITLEMENTS: Record<Tier, Entitlements> = {
	free: { maxWorlds: 3, maxEditors: 2, historyDays: 7, exportPngPx: 4096, features: [] },
	supporter: {
		maxWorlds: 50,
		maxEditors: 10,
		historyDays: null,
		exportPngPx: 8192,
		features: ['exportSvg', 'commercialUse'],
	},
};
