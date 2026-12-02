// The room's copy of a world's size and last change into Postgres (DATA_MODEL §8), with the
// secret key: one of the three places it is used (CLAUDE.md, Admin & entitlements).

export async function mirrorWorld(env: Env, worldId: string, docBytes: number): Promise<void> {
	const secret = env.SUPABASE_SECRET_KEY;
	if (!secret) return;
	const response = await fetch(
		`${env.SUPABASE_URL}/rest/v1/worlds?id=eq.${encodeURIComponent(worldId)}`,
		{
			method: 'PATCH',
			headers: {
				apikey: secret,
				'content-type': 'application/json',
				prefer: 'return=minimal',
			},
			body: JSON.stringify({ doc_bytes: docBytes, updated_at: new Date().toISOString() }),
		},
	);
	if (!response.ok) {
		console.error('mirror failed', worldId, response.status, await response.text());
	}
}
