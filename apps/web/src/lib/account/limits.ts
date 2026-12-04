// What Postgres holds accounts and worlds to (supabase/migrations): the lengths of names and
// descriptions, for the fields that edit them, and how long the trash keeps a world, for the
// pages that say so. A test holds each to its definition in SQL.

export const DISPLAY_NAME_MAX_LENGTH = 60;
export const WORLD_NAME_MAX_LENGTH = 120;
export const WORLD_DESCRIPTION_MAX_LENGTH = 2000;
/** A flag's note on a world in the gallery (PLAN D86). */
export const FLAG_NOTE_MAX_LENGTH = 500;
/** Days a world stays in the trash before it is deleted for good (`private.trash_days()`). */
export const TRASH_DAYS = 30;
