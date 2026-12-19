import { describe, expect, it, vi } from 'vitest';
import { openForPage } from './opening';

describe('openForPage', () => {
	it('gives what arrives while the page is there, and closes nothing', async () => {
		const close = vi.fn();
		const opening = openForPage(Promise.resolve('world'), close);
		expect(await opening.opened).toBe('world');
		expect(close).not.toHaveBeenCalled();
	});

	it('closes what arrives after the page has gone, and gives nothing', async () => {
		const close = vi.fn();
		let arrive: (world: string) => void = () => {};
		const opening = openForPage(new Promise<string>((resolve) => (arrive = resolve)), close);
		opening.leave();
		arrive('world');
		expect(await opening.opened).toBeUndefined();
		expect(close).toHaveBeenCalledExactlyOnceWith('world');
	});

	it('passes on a failure to open, whether or not the page is there', async () => {
		const close = vi.fn();
		const opening = openForPage(Promise.reject(new Error('not found')), close);
		opening.leave();
		await expect(opening.opened).rejects.toThrow('not found');
		expect(close).not.toHaveBeenCalled();
	});
});
