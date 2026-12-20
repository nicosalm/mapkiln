import { isActionFailure } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REPORTS_FORM, WORLD_FORM } from '#lib/admin/forms.js';

const ADA = '6b2f8b1b-88b9-4680-8885-6d15582ff4ee';
const WORLD = '0f0c3c1e-5d6a-4c4e-9a43-2b8f4b8a7d10';

const calls: string[] = [];

/** A service role whose reports table holds nothing, recording what is asked of it in order. */
const service = {
	from: (table: string) => ({
		insert: async (row: { action: string }) => {
			calls.push(`audit ${row.action}`);
			return { error: null };
		},
		select: () => ({
			eq: async () => {
				calls.push(`read ${table}`);
				return { count: 0, data: null, error: null };
			},
		}),
	}),
	rpc: async (name: string) => {
		calls.push(`rpc ${name}`);
		return { data: 'token', error: null };
	},
};

vi.mock('#lib/server/admin/service.js', () => ({ requireService: () => service }));
vi.mock('cloudflare:workers', () => ({ env: {} }));

const { actions } = await import('./+page.server');

type Action = (event: never) => Promise<unknown>;

/** Runs an action as the admin Ada on the flags page. */
async function post(action: Action, fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	return action({
		locals: { admin: { adminId: ADA } },
		request: new Request('https://mapkiln.test/admin/flags', { method: 'POST', body }),
		url: new URL('https://mapkiln.test/admin/flags'),
	} as never);
}

describe('an action on the flags page', () => {
	beforeEach(() => {
		calls.length = 0;
	});

	// Regression: any string was taken as the account, and written to the audit log as its target.
	it('refuses to dismiss the reports of anything but an account’s id, writing nothing', async () => {
		const result = await post(actions.dismissAccount as Action, {
			[REPORTS_FORM.account]: 'not an account',
			[REPORTS_FORM.reason]: 'spam',
		});
		expect(isActionFailure(result)).toBe(true);
		expect(calls).toEqual([]);
	});

	// Regression: the flags page opened any world to read, and the log said it came from the queue.
	it('opens to read only a world with flags or notices on it', async () => {
		const result = await post(actions.view as Action, {
			[WORLD_FORM.world]: WORLD,
			[WORLD_FORM.reason]: 'reviewing a flag',
		});
		expect(isActionFailure(result)).toBe(true);
		expect(calls).toEqual(['audit world.view_content', 'read reports']);
	});
});
