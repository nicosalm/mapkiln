import { isActionFailure, isHttpError } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { STANDING_FORM, WORLD_FORM } from '#lib/admin/forms.js';

const ADA = '6b2f8b1b-88b9-4680-8885-6d15582ff4ee';
const BO = '592e24c8-894e-4872-bb9a-28d79a306c75';
const WORLD = '0f0c3c1e-5d6a-4c4e-9a43-2b8f4b8a7d10';

const calls: string[] = [];

/** A service role that owns nothing and knows no account, recording what is asked of it in order. */
const service = {
	from: (table: string) => ({
		insert: async (row: { action: string }) => {
			calls.push(`audit ${row.action}`);
			return { error: null };
		},
		select: () => {
			const query = {
				eq: () => query,
				maybeSingle: async () => {
					calls.push(`read ${table}`);
					return { data: null, error: null };
				},
			};
			return query;
		},
	}),
	rpc: async (name: string) => {
		calls.push(`rpc ${name}`);
		return { data: null, error: null };
	},
};

vi.mock('#lib/server/admin/service.js', () => ({ requireService: () => service }));

const { actions } = await import('./+page.server');

type Action = (event: never) => Promise<unknown>;

/** Runs an action as the admin Ada on Bo's account page, whatever it ends in. */
async function post(action: Action, fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const event = {
		locals: { admin: { adminId: ADA } },
		params: { id: BO },
		request: new Request(`https://mapkiln.test/admin/accounts/${BO}`, { method: 'POST', body }),
	};
	try {
		return await action(event as never);
	} catch (thrown) {
		if (isHttpError(thrown)) return thrown;
		throw thrown;
	}
}

describe('an action on an account’s page', () => {
	const asked = { [WORLD_FORM.world]: WORLD, [WORLD_FORM.reason]: 'support ticket' };
	const cases: [string, Action, Record<string, string>, string][] = [
		[
			'delete',
			actions.delete as Action,
			{ [STANDING_FORM.reason]: 'spam', [STANDING_FORM.confirm]: 'bo@example.com' },
			'account.delete',
		],
		[
			'transfer',
			actions.transfer as Action,
			{ ...asked, [WORLD_FORM.to]: 'ada@example.com' },
			'world.transfer',
		],
		['restore', actions.restore as Action, asked, 'world.restore'],
		['view', actions.view as Action, asked, 'world.view_content'],
	];

	it.each(cases)(
		'%s writes its audit row before it reads anything, refused or not',
		async (_, action, fields, logged) => {
			calls.length = 0;
			const result = await post(action, fields);
			expect(isActionFailure(result) || isHttpError(result)).toBe(true);
			expect(calls.length).toBeGreaterThan(1);
			expect(calls[0]).toBe(`audit ${logged}`);
		},
	);
});
