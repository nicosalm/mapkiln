import { describe, expect, it, vi } from 'vitest';
import { WorldMarks, worldMarksPath } from './world-marks.svelte';

/** The app's server, answering for the people given each time it is asked. */
function server(...answers: { id: string; mark?: string }[][]) {
	let asked = 0;
	return vi.fn(async () => {
		const people = answers[Math.min(asked, answers.length - 1)];
		asked += 1;
		return new Response(JSON.stringify({ people }));
	});
}

describe('the marks on the people in a world', () => {
	it('are asked for once for everyone the answer covers, and kept only where they are marks', async () => {
		const send = server([{ id: 'ada', mark: 'staff' }, { id: 'bo', mark: 'admin' }, { id: 'cy' }]);
		const marks = new WorldMarks('w1', send as unknown as typeof fetch);
		await marks.meet(['bo']);
		await marks.meet(['ada', 'bo', 'cy']);
		expect(send).toHaveBeenCalledExactlyOnceWith(worldMarksPath('w1'));
		expect([marks.of('ada'), marks.of('bo'), marks.of('cy')]).toEqual([
			'staff',
			undefined,
			undefined,
		]);
	});

	it('are asked for again when someone new is shown, and once only for someone never answered for', async () => {
		const send = server(
			[{ id: 'ada' }],
			[{ id: 'ada' }, { id: 'dee', mark: 'founder' }],
			[{ id: 'ada' }],
		);
		const marks = new WorldMarks('w1', send as unknown as typeof fetch);
		await marks.meet(['ada']);
		await marks.meet(['ada', 'dee']);
		expect(marks.of('dee')).toBe('founder');
		await marks.meet(['eve']);
		await marks.meet(['eve']);
		expect(send).toHaveBeenCalledTimes(3);
	});

	it('keep a newer answer over an older one that arrives after it', async () => {
		let answerFirst: (response: Response) => void = () => {};
		const send = vi
			.fn<typeof fetch>()
			.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ people: [{ id: 'ada', mark: 'founder' }] })),
			);
		const marks = new WorldMarks('w1', send);
		const first = marks.meet(['ada']);
		await marks.meet(['bo']);
		answerFirst(new Response(JSON.stringify({ people: [{ id: 'ada' }] })));
		await first;
		expect(marks.of('ada')).toBe('founder');
	});
});
