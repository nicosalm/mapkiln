import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { type CopyrightNotice, NOTICE_MESSAGES, NoticeSchema } from '../copyright/notices';
import type { Limiter } from './codes';
import { noticeFor } from './notices';

const ADDRESS = '203.0.113.7';
const WORLD = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const NOTICE: CopyrightNotice = {
	world: `https://mapkiln.com/w/${WORLD}#view=tok`,
	work: 'The Atlas of Holt, 2019.',
	infringing: 'Its coast copies plate 4.',
	name: 'Rae Marsh',
	email: 'rae@example.com',
	address: '',
	phone: '',
	signature: 'Rae Marsh',
};

function postgres(error?: { code?: string; hint?: string }) {
	const rpc = vi.fn(async () => ({ data: null, error: error ?? null }));
	return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const limiter = (success: boolean): Limiter & { keys: string[] } => {
	const keys: string[] = [];
	return {
		keys,
		limit: async ({ key }) => {
			keys.push(key);
			return { success };
		},
	};
};

describe('a copyright notice on the server', () => {
	it('holds each address to a few a minute, then gives Postgres the world its address names', async () => {
		const { client, rpc } = postgres();
		const limits = limiter(true);
		expect(await noticeFor(client, limits, ADDRESS, NOTICE)).toEqual({ status: 200, body: {} });
		expect(limits.keys).toEqual([`address:${ADDRESS}`]);
		expect(rpc).toHaveBeenCalledWith('file_copyright_notice', {
			p_world_id: WORLD,
			p_work: NOTICE.work,
			p_infringing: NOTICE.infringing,
			p_name: NOTICE.name,
			p_email: NOTICE.email,
			p_address: '',
			p_phone: '',
			p_signature: NOTICE.signature,
		});
	});

	it('asks Postgres nothing once the limit is reached', async () => {
		const { client, rpc } = postgres();
		expect(await noticeFor(client, limiter(false), ADDRESS, NOTICE)).toEqual({
			status: 429,
			body: { message: NOTICE_MESSAGES.tooFast },
		});
		expect(rpc).not.toHaveBeenCalled();
	});

	it('says why Postgres took no notice: no such world, too many waiting, or a failure', async () => {
		const answer = async (error: { code?: string; hint?: string }) =>
			noticeFor(postgres(error).client, limiter(true), ADDRESS, NOTICE);
		expect(await answer({ code: 'P0002' })).toEqual({
			status: 404,
			body: { message: NOTICE_MESSAGES.noWorld },
		});
		expect(await answer({ code: '23514', hint: 'waiting' })).toEqual({
			status: 409,
			body: { message: NOTICE_MESSAGES.waiting },
		});
		expect(await answer({ code: 'XX000' })).toEqual({
			status: 500,
			body: { message: NOTICE_MESSAGES.failed },
		});
	});

	it('takes a notice only whole: a world’s address, each part within its length, an address to answer to', () => {
		expect(NoticeSchema.safeParse(NOTICE).success).toBe(true);
		for (const broken of [
			{ world: 'https://mapkiln.com/gallery' },
			{ work: '  ' },
			{ infringing: '' },
			{ email: 'rae.example.com' },
			{ signature: '' },
			{ work: 'x'.repeat(2001) },
			{ name: 'x'.repeat(301) },
		]) {
			expect(NoticeSchema.safeParse({ ...NOTICE, ...broken }).success, JSON.stringify(broken)).toBe(
				false,
			);
		}
	});
});
