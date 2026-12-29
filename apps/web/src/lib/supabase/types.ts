// The project's database as Postgres describes it (`pnpm gen:types`, from the local stack), and
// the client it types: each table's rows and each function's arguments and answer are checked.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database as Generated } from './database.types';

/**
 * The arguments a function takes as null that the generated types call not null: Postgres says
 * nothing of a parameter's nulls, so every one is typed as given. Listed here as they are met.
 */
interface NullableArgs {
	admin_make_codes: 'p_prefix' | 'p_days' | 'p_expires_at';
	add_world_version: 'p_name';
	admin_set_notice: 'p_notice';
	record_subscription: 'p_ends';
}

type Functions = Generated['public']['Functions'];

type Typed<F extends keyof Functions> = F extends keyof NullableArgs
	? Omit<Functions[F], 'Args'> & {
			Args: {
				[A in keyof Functions[F]['Args']]: A extends NullableArgs[F]
					? Functions[F]['Args'][A] | null
					: Functions[F]['Args'][A];
			};
		}
	: Functions[F];

export type Database = Omit<Generated, 'public'> & {
	public: Omit<Generated['public'], 'Functions'> & {
		Functions: { [F in keyof Functions]: Typed<F> };
	};
};

/** A Supabase client of this project. */
export type Supabase = SupabaseClient<Database>;
