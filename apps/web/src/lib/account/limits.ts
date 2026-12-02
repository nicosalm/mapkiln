// Lengths Postgres holds account and world metadata to (supabase/migrations), for the fields that
// edit them. A test holds each to its definition in SQL.

export const DISPLAY_NAME_MAX_LENGTH = 60;
export const WORLD_NAME_MAX_LENGTH = 120;
export const WORLD_DESCRIPTION_MAX_LENGTH = 2000;
