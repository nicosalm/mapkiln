import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ADMIN_PAGE_MAX } from '../admin/paging';
import {
	BIO_MAX_LENGTH,
	DEFAULT_DISPLAY_NAME,
	DISPLAY_NAME_MAX_LENGTH,
	FLAG_NOTE_MAX_LENGTH,
	FLAGS_PER_DAY,
	LISTING_ACCOUNT_DAYS,
	NAME_CHANGES_PER_DAY,
	NEW_WORLDS_PER_HOUR,
	NOTICE_LINE_MAX_LENGTH,
	NOTICE_TEXT_MAX_LENGTH,
	STRIKES_TO_CLOSE,
	TIER_ENTITLEMENTS,
	TRASH_DAYS,
	USERNAME_MAX_LENGTH,
	USERNAME_MIN_LENGTH,
	VERSIONS_PER_WORLD_PER_DAY,
	VOTING_ACCOUNT_DAYS,
	WEBSITE_MAX_LENGTH,
	WORLD_DESCRIPTION_MAX_LENGTH,
	WORLD_NAME_MAX_LENGTH,
} from './limits';
import { PAID_TIERS } from './plan';

const MIGRATIONS = join(import.meta.dirname, '../../../../../supabase/migrations');

/** Every migration, in the order they run. */
const SQL = readdirSync(MIGRATIONS)
	.filter((file) => file.endsWith('.sql'))
	.sort()
	.map((file) => readFileSync(join(MIGRATIONS, file), 'utf8'))
	.join('\n');

function sqlLimit(name: string): number | undefined {
	const pattern = new RegExp(`function private\\.${name}\\(\\)[^$]*\\$\\$\\s*select (\\d+)`, 'g');
	const definitions = [...SQL.matchAll(pattern)].map((match) => Number(match[1]));
	return definitions.at(-1);
}

it('names an account with no name of its own as Postgres does', () => {
	const pattern = /function private\.default_display_name\(\)[^$]*\$\$\s*select '([^']+)'/g;
	expect([...SQL.matchAll(pattern)].at(-1)?.[1]).toBe(DEFAULT_DISPLAY_NAME);
});

it('holds names and descriptions to the lengths Postgres holds them to', () => {
	expect(sqlLimit('display_name_max_length')).toBe(DISPLAY_NAME_MAX_LENGTH);
	expect(sqlLimit('bio_max_length')).toBe(BIO_MAX_LENGTH);
	expect(sqlLimit('website_max_length')).toBe(WEBSITE_MAX_LENGTH);
	expect(sqlLimit('world_name_max_length')).toBe(WORLD_NAME_MAX_LENGTH);
	expect(sqlLimit('world_description_max_length')).toBe(WORLD_DESCRIPTION_MAX_LENGTH);
	expect(sqlLimit('flag_note_max_length')).toBe(FLAG_NOTE_MAX_LENGTH);
});

it('says the trash keeps a world as long as Postgres keeps it', () => {
	expect(sqlLimit('trash_days')).toBe(TRASH_DAYS);
});

it('holds a copyright notice to the lengths Postgres holds it to, and counts strikes as it does', () => {
	expect(sqlLimit('notice_text_max_length')).toBe(NOTICE_TEXT_MAX_LENGTH);
	expect(sqlLimit('notice_line_max_length')).toBe(NOTICE_LINE_MAX_LENGTH);
	expect(sqlLimit('strikes_to_close')).toBe(STRIKES_TO_CLOSE);
});

it('asks for no more of an admin list at once than Postgres gives', () => {
	expect(sqlLimit('admin_page_max')).toBe(ADMIN_PAGE_MAX);
});

it('says how often names change and worlds are made as Postgres allows', () => {
	expect(sqlLimit('name_changes_per_day')).toBe(NAME_CHANGES_PER_DAY);
	expect(sqlLimit('new_worlds_per_hour')).toBe(NEW_WORLDS_PER_HOUR);
	expect(sqlLimit('versions_per_world_per_day')).toBe(VERSIONS_PER_WORLD_PER_DAY);
});

it('says how old an account must be to list and to vote, and how much it may flag, as Postgres holds it to', () => {
	expect(sqlLimit('listing_account_days')).toBe(LISTING_ACCOUNT_DAYS);
	expect(sqlLimit('voting_account_days')).toBe(VOTING_ACCOUNT_DAYS);
	expect(sqlLimit('flags_per_day')).toBe(FLAGS_PER_DAY);
});

it('holds usernames to the length Postgres holds them to', () => {
	expect(sqlLimit('username_min_length')).toBe(USERNAME_MIN_LENGTH);
	expect(sqlLimit('username_max_length')).toBe(USERNAME_MAX_LENGTH);
});

it('sells each tier as holding what the entitlement config gives it', () => {
	const configs = [...SQL.matchAll(/entitlement_config[^$]*\$config\$([\s\S]*?)\$config\$/g)];
	const latest = JSON.parse(configs.at(-1)?.[1] ?? 'null');
	expect(latest.free).toEqual(TIER_ENTITLEMENTS.free);
	expect(Object.keys(latest.tiers)).toEqual([...PAID_TIERS]);
	for (const tier of PAID_TIERS) expect(latest.tiers[tier]).toEqual(TIER_ENTITLEMENTS[tier]);
});
