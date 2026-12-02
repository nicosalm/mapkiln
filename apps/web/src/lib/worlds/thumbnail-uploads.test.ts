import { thumbnailKey } from '@map/sync';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SnapshotStore } from '../editor/snapshot-store';
import type { CloudContext, CloudWorld } from './cloud';
import { sendThumbnail } from './thumbnail-uploads';
import { THUMBNAIL, thumbnailPath } from './thumbnails';

const listed = vi.hoisted(() => ({ world: undefined as unknown }));
vi.mock('./cloud', () => ({ findCloudWorld: async () => listed.world }));

const WORLD = '00000000-0000-4000-8000-000000000001';
const DRAWN_AT = 5000;
const cloud = {} as CloudContext;

function store(drawnAt: number | undefined): SnapshotStore {
	const picture = { light: new Blob(['day']), dark: new Blob(['night']) };
	return {
		load: async () => ({ key: 'k', picture, drawnAt }),
		save: async () => {},
		remove: async () => {},
	};
}

const world = (role: CloudWorld['role'], drawnAtMs?: number) =>
	({
		id: WORLD,
		role,
		thumbnailKey: drawnAtMs === undefined ? undefined : thumbnailKey(WORLD, drawnAtMs),
	}) as CloudWorld;

beforeEach(() => {
	listed.world = undefined;
});

describe('sendThumbnail', () => {
	it('sends both pictures with when they were drawn, for a world of the account’s own', async () => {
		listed.world = world('owner', DRAWN_AT - 1);
		const send = vi.fn(async () => new Response());
		await sendThumbnail(cloud, WORLD, store(DRAWN_AT), send);
		expect(send).toHaveBeenCalledTimes(1);
		const [path, init] = send.mock.calls[0] as unknown as [string, RequestInit];
		expect(path).toBe(thumbnailPath(WORLD));
		expect(init.method).toBe('PUT');
		const form = init.body as FormData;
		expect(form.get(THUMBNAIL.drawnAtField)).toBe(String(DRAWN_AT));
		expect(await (form.get('dark') as Blob).text()).toBe('night');
	});

	it('sends nothing for another’s world, a guest’s, one as new already, or an undated picture', async () => {
		const send = vi.fn(async () => new Response());
		for (const [shown, drawnAt] of [
			[world('editor'), DRAWN_AT],
			[undefined, DRAWN_AT],
			[world('owner', DRAWN_AT), DRAWN_AT],
			[world('owner'), undefined],
		] as const) {
			listed.world = shown;
			await sendThumbnail(cloud, WORLD, store(drawnAt), send);
		}
		expect(send).not.toHaveBeenCalled();
	});
});
