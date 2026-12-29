// Where the site's /discord leads: the invite set in the admin area, or the app's own where none
// is set or Postgres cannot say in time, so the link always leads somewhere.
import { SITE } from '@map/shared';
import { inviteIn } from '../admin/discord-invite';
import { anonSupabase } from './supabase';

const TIMEOUT_MS = 2_000;

export async function discordInvite(client = anonSupabase()): Promise<string> {
	if (!client) return SITE.discord;
	try {
		const { data } = await client
			.rpc('discord_invite')
			.abortSignal(AbortSignal.timeout(TIMEOUT_MS));
		return inviteIn(data ?? '') ?? SITE.discord;
	} catch {
		return SITE.discord;
	}
}
