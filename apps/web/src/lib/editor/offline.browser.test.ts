import { TYPEFACE_FILES } from '@map/text';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadExportWorker } from '../export/export';
import { fetchEveryFace } from './faces';
import { fetchAheadForOffline } from './offline';

const EVERY_FILE = new Set(Object.values(TYPEFACE_FILES).flatMap((files) => Object.values(files)));
const fileOf = (url: string) =>
	decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() ?? '');

describe('what the editor fetches ahead for offline use', () => {
	afterEach(() => vi.restoreAllMocks());

	it('loads the export worker’s code and ends the worker', async () => {
		const terminate = vi.spyOn(Worker.prototype, 'terminate');
		await loadExportWorker();
		expect(terminate).toHaveBeenCalledOnce();
	});

	it('fetches the file of every face of every typeface, each once', async () => {
		const fetched = vi.spyOn(window, 'fetch');
		await fetchEveryFace();
		const files = fetched.mock.calls.map(([url]) => fileOf(String(url)));
		expect(files).toHaveLength(EVERY_FILE.size);
		expect(new Set(files)).toEqual(EVERY_FILE);
	});

	it('waits for the page to be idle, and settles whatever a fetch does', async () => {
		vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
		const idle = vi.spyOn(window, 'requestIdleCallback');
		await expect(fetchAheadForOffline()).resolves.toBeUndefined();
		expect(idle).toHaveBeenCalledOnce();
	});
});
