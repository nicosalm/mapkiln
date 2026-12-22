import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../testing/memory-storage';
import { clearCopies, resumeClearing } from './clear-copies';

const cleared = vi.hoisted(() => vi.fn(async () => true));
vi.mock('./cloud-copies', () => ({ clearCloudCopies: cleared }));

beforeEach(() => {
	vi.stubGlobal('localStorage', memoryStorage());
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	cleared.mockReset().mockResolvedValue(true);
});

describe('clearing the copies of an account’s worlds', () => {
	it('is done once, and not again on the next page load', async () => {
		await clearCopies();
		await resumeClearing();
		expect(cleared).toHaveBeenCalledOnce();
	});

	// Regression: offline, the code that clears failed to load and nothing tried again.
	it('is tried again on each page load until it succeeds', async () => {
		cleared.mockRejectedValueOnce(new Error('offline'));
		await clearCopies();
		cleared.mockResolvedValueOnce(false);
		await resumeClearing();
		await resumeClearing();
		expect(cleared).toHaveBeenCalledTimes(3);
		await resumeClearing();
		expect(cleared).toHaveBeenCalledTimes(3);
	});

	it('is not done on a page load nobody signed out before', async () => {
		await resumeClearing();
		expect(cleared).not.toHaveBeenCalled();
	});
});
