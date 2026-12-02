// Who is connecting and what they may do in a world (DATA_MODEL §7). The token is checked
// against Supabase's public signing keys; the role is read with the person's own token, so the
// access rules that keep the worlds page honest decide here too, a world in the trash included.
import { ROLES, type Role } from '@map/sync';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { HttpStatus } from './http';

const AUDIENCE = 'authenticated';

/**
 * Supabase could not be asked, so nothing is known of who is connecting. It is never read as a
 * no: the room sends the socket back to try again, and refuses only on an answer.
 */
export class Unreachable extends Error {}

/**
 * What is wrong with a token itself. Any other failure to check one is Supabase's keys out of
 * reach, or not yet the ones it was signed with after they change: no fault of the token's.
 */
const TOKEN_FAULTS = [
	errors.JWTExpired,
	errors.JWTClaimValidationFailed,
	errors.JWTInvalid,
	errors.JWSInvalid,
	errors.JWSSignatureVerificationFailed,
	errors.JOSEAlgNotAllowed,
] as const;

/** Asks Supabase's REST API; an outage or a limit on requests is no answer. */
async function ask(url: string, init: RequestInit): Promise<Response> {
	const response = await fetch(url, init).catch(() => undefined);
	if (
		!response ||
		response.status >= HttpStatus.serverError ||
		response.status === HttpStatus.tooManyRequests
	) {
		throw new Unreachable();
	}
	return response;
}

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
	} catch (error) {
		if (TOKEN_FAULTS.some((fault) => error instanceof fault)) return undefined;
		throw new Unreachable();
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
	const response = await ask(`${supabaseUrl}/rest/v1/world_members?${query}`, {
		headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
	});
	if (!response.ok) return undefined;
	const rows = (await response.json()) as { role?: unknown }[];
	const role = rows[0]?.role;
	return ROLES.find((known) => known === role);
}

/** The world a public link opens, while it is open to its link (PLAN D41); asked as anyone may. */
export async function publicWorld(
	supabaseUrl: string,
	publishableKey: string,
	publicToken: string,
): Promise<string | undefined> {
	const response = await ask(`${supabaseUrl}/rest/v1/rpc/public_world`, {
		method: 'POST',
		headers: { apikey: publishableKey, 'content-type': 'application/json' },
		body: JSON.stringify({ p_token: publicToken }),
	});
	if (!response.ok) return undefined;
	const rows = (await response.json()) as { id?: unknown }[];
	const id = rows[0]?.id;
	return typeof id === 'string' ? id : undefined;
}

/**
 * Everyone's role in a world as it stands, read with the secret key when Postgres says sharing
 * changed. A world in the trash leaves its owner alone in it, as the access rules do. A read
 * that is refused (a wrong key) is no answer either.
 */
export async function worldRoles(
	supabaseUrl: string,
	secretKey: string,
	worldId: string,
): Promise<Map<string, Role>> {
	const headers = { apikey: secretKey };
	const id = encodeURIComponent(worldId);
	const [members, worlds] = await Promise.all([
		ask(`${supabaseUrl}/rest/v1/world_members?world_id=eq.${id}&select=user_id,role`, {
			headers,
		}),
		ask(`${supabaseUrl}/rest/v1/worlds?id=eq.${id}&select=deleted_at`, { headers }),
	]);
	if (!members.ok || !worlds.ok) throw new Unreachable();
	const trashed =
		((await worlds.json()) as { deleted_at?: string | null }[])[0]?.deleted_at != null;
	const roles = new Map<string, Role>();
	for (const row of (await members.json()) as { user_id: string; role: unknown }[]) {
		const role = ROLES.find((known) => known === row.role);
		if (role && (!trashed || role === 'owner')) roles.set(row.user_id, role);
	}
	return roles;
}
