import { describe, expect, it } from 'vitest';
import type { Supabase } from '../supabase/types';
import { CloudError, check, emailInvites, listCloudWorlds } from './cloud';

/** A client whose every function answers with the rows given. */
const answering = (rows: unknown[]) =>
	({ rpc: async () => ({ data: rows, error: null }) }) as unknown as Supabase;

const ROW = {
	id: 'w1',
	name: 'Aldmark',
	role: 'owner',
	owner_id: 'ada',
	owner_name: null,
	created_at: '2026-12-01T00:00:00Z',
	updated_at: '2026-12-02T00:00:00Z',
	deleted_at: null,
	visibility: 'listed',
	member_count: 1,
	thumbnail_key: null,
};

describe('check', () => {
	it('gives Postgres’s answer, and its refusal as a CloudError with its code and hint', () => {
		expect(check({ data: 7, error: null })).toBe(7);
		const refused = () =>
			check({ data: null, error: { message: 'at limit', code: '54000', hint: 'maxWorlds' } });
		expect(refused).toThrow(CloudError);
		expect(refused).toThrow(expect.objectContaining({ code: '54000', hint: 'maxWorlds' }));
	});
});

describe('reading what Postgres holds as text', () => {
	it('reads a visibility it knows, and any other as private, never as more open', async () => {
		const [listed, unknown] = await listCloudWorlds(
			answering([ROW, { ...ROW, id: 'w2', visibility: 'public' }]),
		);
		expect(listed?.visibility).toBe('listed');
		expect(unknown?.visibility).toBe('private');
	});

	it('lists no invite to own a world', async () => {
		const invites = await emailInvites(
			answering([
				{ email: 'bo@example.com', role: 'editor' },
				{ email: 'cy@example.com', role: 'owner' },
			]),
			'w1',
		);
		expect(invites).toEqual([{ email: 'bo@example.com', role: 'editor' }]);
	});
});
