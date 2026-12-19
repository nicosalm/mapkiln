import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startDrawing, starting } from './start-drawing.svelte';

const told = vi.hoisted(() => ({ error: vi.fn() }));
const made = vi.hoisted(() => ({
	startWorld: vi.fn(async (_start?: string) => {}),
}));
vi.mock('../notify', () => ({ notify: told }));
vi.mock('./start', () => made);

beforeEach(() => {
	told.error.mockClear();
	made.startWorld.mockReset();
	made.startWorld.mockImplementation(async () => {});
});

describe('startDrawing', () => {
	// Regression: nothing showed while a world was made, and a second press made a second world.
	it('says which start is under way, and begins no other until it is done', async () => {
		let done: () => void = () => {};
		made.startWorld.mockImplementation(() => new Promise<void>((resolve) => (done = resolve)));
		const first = startDrawing('starter');
		expect(starting.now).toBe('starter');
		await startDrawing('blank');
		await vi.waitFor(() => expect(made.startWorld).toHaveBeenCalledOnce());
		done();
		await first;
		expect(starting.now).toBe(false);
		expect(made.startWorld).toHaveBeenCalledWith('starter');
	});

	// Regression: a failure other than a limit was let through to callers that said nothing.
	it('says a world could not be made, and may be asked again', async () => {
		made.startWorld.mockRejectedValueOnce(new Error('offline'));
		const quiet = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
		await startDrawing();
		expect(told.error).toHaveBeenCalledOnce();
		expect(quiet).toHaveBeenCalledOnce();
		expect(starting.now).toBe(false);
		await startDrawing();
		expect(made.startWorld).toHaveBeenCalledTimes(2);
	});
});
