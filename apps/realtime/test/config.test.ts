import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SITE } from '@map/shared';
import { WORLD_MAX_BYTES } from '@map/sync';
import { expect, it } from 'vitest';

interface Deployment {
	name?: string;
	workers_dev?: boolean;
	routes?: { pattern: string }[];
	r2_buckets: { bucket_name: string }[];
	ratelimits?: { namespace_id: string }[];
	vars: Record<string, string | number>;
}

/** Errors from both go to one GlitchTip project, which tells them apart by hostname. */
const SHARED_VARS = new Set(['ERROR_REPORTS_DSN', 'DOC_LIMIT_BYTES', 'VERSION_EVERY_MS']);

const settingsOf = (app: string) =>
	readFileSync(resolve(import.meta.dirname, `../../${app}/wrangler.jsonc`), 'utf8');

const deploymentsOf = (app: string): Record<'preview' | 'production', Deployment> =>
	JSON.parse(settingsOf(app)).env;

it('holds every deployment’s worlds to the size the app says they hold', () => {
	const limits = [...settingsOf('realtime').matchAll(/"DOC_LIMIT_BYTES":\s*(\d+)/g)].map((match) =>
		Number(match[1]),
	);
	expect(limits.length).toBeGreaterThan(0);
	expect(new Set(limits)).toEqual(new Set([WORLD_MAX_BYTES]));
});

it.each(['web', 'realtime'])('keeps production apart from preview in %s', (app) => {
	const { preview, production } = deploymentsOf(app);
	const own = ({ name, r2_buckets, ratelimits = [], vars }: Deployment) => [
		name,
		...r2_buckets.map((bucket) => bucket.bucket_name),
		...ratelimits.map((limit) => limit.namespace_id),
		...Object.entries(vars).flatMap(([key, value]) => (SHARED_VARS.has(key) ? [] : [value])),
	];
	const previews = new Set(own(preview));
	expect(own(production).filter((value) => previews.has(value))).toEqual([]);
});

it('serves production at the site’s own domain alone, with both Workers on one database', () => {
	const { production: web } = deploymentsOf('web');
	const { production: realtime } = deploymentsOf('realtime');
	const [webHost, realtimeHost] = [web, realtime].map((worker) => worker.routes?.[0]?.pattern);
	expect(webHost).toBe(SITE.domain);
	expect([web.workers_dev, realtime.workers_dev]).toEqual([false, false]);
	expect(web.vars.REALTIME_URL).toBe(`wss://${realtimeHost}`);
	expect(realtime.vars).toMatchObject({
		APP_URL: SITE.url,
		ALLOWED_ORIGINS: SITE.url,
		SUPABASE_URL: web.vars.SUPABASE_URL,
		SUPABASE_PUBLISHABLE_KEY: web.vars.SUPABASE_PUBLISHABLE_KEY,
	});
});
