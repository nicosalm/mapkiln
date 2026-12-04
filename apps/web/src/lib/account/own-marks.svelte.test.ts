import { describe, expect, it, vi } from 'vitest';
import { OWN_MARKS_API, ownMarks } from './own-marks.svelte';

const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body)));

describe('the marks on one’s own avatar, in the browser', () => {
	it('are asked of the server once for each account, and only marks are kept', async () => {
		const send = answer({ marks: ['staff', 'admin', 'founder'] });
		await ownMarks.read('ada', send as unknown as typeof fetch);
		await ownMarks.read('ada', send as unknown as typeof fetch);
		expect(send).toHaveBeenCalledOnce();
		expect(send).toHaveBeenCalledWith(OWN_MARKS_API);
		expect(ownMarks.value).toEqual(['staff', 'founder']);
		await ownMarks.read('bo', answer({ marks: [] }) as unknown as typeof fetch);
		expect(ownMarks.value).toEqual([]);
	});
});
