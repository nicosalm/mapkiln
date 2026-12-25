import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareStart, startDrawing, starting } from './start-drawing.svelte';

const told = vi.hoisted(() => ({ error: vi.fn() }));
const made = vi.hoisted(() => ({
	startWorld: vi.fn(async (_start?: string) => {}),
}));
const read = vi.hoisted(() => ({ preloadCode: vi.fn(async (_route: string) => {}) }));
vi.mock('../notify', () => ({ notify: told }));
vi.mock('$app/navigation', () => read);
vi.mock('./start', () => made);

beforeEach(() => {
	told.error.mockClear();
	read.preloadCode.mockReset();
	read.preloadCode.mockImplementation(async () => {});
	made.startWorld.mockReset();
	made.startWorld.mockImplementation(async () => {});
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('startDrawing', () => {
	// Regression: nothing showed while a world was made on a slow connection, and a second press
	// made a second world.
	it('says which start is under way once it takes a while, and begins no other until it is done', async () => {
		let done: () => void = () => {};
		made.startWorld.mockImplementation(() => new Promise<void>((resolve) => (done = resolve)));
		const first = startDrawing('starter');
		await startDrawing('blank');
		await vi.waitFor(() => expect(made.startWorld).toHaveBeenCalledOnce());
		// Regression: the button's words changed for a moment on every press.
		vi.advanceTimersByTime(500);
		expect(starting.now).toBe(false);
		vi.advanceTimersByTime(600);
		expect(starting.now).toBe('starter');
		done();
		await first;
		expect(starting.now).toBe(false);
		expect(made.startWorld).toHaveBeenCalledWith('starter');
	});

	it('says nothing of a start that is done at once, then or later', async () => {
		await startDrawing();
		vi.advanceTimersByTime(5_000);
		expect(starting.now).toBe(false);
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

describe('what a start needs', () => {
	const EDITOR = '/w/[id]';

	// Regression: the editor's code was asked for once the world had been made, one wait after another.
	it('is read together: the editor while the world is being made', async () => {
		let done: () => void = () => {};
		made.startWorld.mockImplementation(() => new Promise<void>((resolve) => (done = resolve)));
		const start = startDrawing();
		await vi.waitFor(() => expect(made.startWorld).toHaveBeenCalledOnce());
		expect(read.preloadCode).toHaveBeenCalledWith(EDITOR);
		done();
		await start;
	});

	it('is read ahead of a press, which starts nothing and says nothing where it cannot be read', async () => {
		read.preloadCode.mockRejectedValueOnce(new Error('offline'));
		prepareStart();
		await vi.waitFor(() => expect(read.preloadCode).toHaveBeenCalledWith(EDITOR));
		expect(made.startWorld).not.toHaveBeenCalled();
		expect(told.error).not.toHaveBeenCalled();
		expect(starting.now).toBe(false);
	});
});
