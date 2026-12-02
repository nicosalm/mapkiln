// Who is connecting and what they may do in a world (DATA_MODEL §7). The token is checked
// against Supabase's public signing keys; the role is read with the person's own token, so the
// access rules that keep the worlds page honest decide here too, a world in the trash included.
import { ROLES, type Role } from '@map/sync';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const AUDIENCE = 'authenticated';

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function keySet(supabaseUrl: string) {
	let keys = keySets.get(supabaseUrl);
	if (!keys) {
		keys = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
		keySets.set(supabaseUrl, keys);
	}
	return keys;
}

/** The user id a valid access token names, or undefined. */
export async function verifyToken(supabaseUrl: string, token: string): Promise<string | undefined> {
	try {
		const { payload } = await jwtVerify(token, keySet(supabaseUrl), {
			issuer: `${supabaseUrl}/auth/v1`,
			audience: AUDIENCE,
		});
		return payload.sub;
	} catch {
		return undefined;
	}
}

/** The person's role in the world, or undefined when they have none or it is in the trash. */
export async function lookupRole(
	supabaseUrl: string,
	publishableKey: string,
	token: string,
	worldId: string,
	userId: string,
): Promise<Role | undefined> {
	const query = new URLSearchParams({
		select: 'role',
		world_id: `eq.${worldId}`,
		user_id: `eq.${userId}`,
	});
	const response = await fetch(`${supabaseUrl}/rest/v1/world_members?${query}`, {
		headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
	});
	if (!response.ok) return undefined;
	const rows = (await response.json()) as { role?: unknown }[];
	const role = rows[0]?.role;
	return ROLES.find((known) => known === role);
}
