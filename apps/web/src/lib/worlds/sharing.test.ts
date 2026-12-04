import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import { AT_EDITOR_LIMIT, WorldSharing } from './sharing.svelte';

/** A client that refuses one function as Postgres would, and answers every other with nothing. */
function refusing(name: string, error: { message: string; code: string; hint?: string }) {
	return {
		rpc: async (called: string) =>
			called === name ? { data: null, error } : { data: [], error: null },
	} as unknown as SupabaseClient;
}

it('says why someone is not made an editor past the owner’s limit', async () => {
	const sharing = new WorldSharing(
		refusing('set_member_role', {
			message: 'this world has as many editors as its owner’s plan allows',
			code: '54000',
			hint: 'maxEditors',
		}),
		'world',
		'owner',
	);
	await sharing.setRole('someone', 'editor');
	expect(sharing.error).toBe(AT_EDITOR_LIMIT);
});

it('says only that it did not work for a refusal it has no words for', async () => {
	const sharing = new WorldSharing(
		refusing('set_member_role', { message: 'connection lost', code: '08006' }),
		'world',
		'owner',
	);
	await sharing.setRole('someone', 'editor');
	expect(sharing.error).not.toBe(AT_EDITOR_LIMIT);
	expect(sharing.error).toBeDefined();
});
