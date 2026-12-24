import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT_NEW_WORLD_RATE, CloudError, worldLimitNotice } from './cloud';
import { protectStorage, startWorld } from './start';

const session = vi.hoisted(() => ({ signedIn: false }));
const told = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
const went = vi.hoisted(() => vi.fn(async () => {}));
/** What making a world is refused with, if it is. */
const making = vi.hoisted(() => ({ refusal: undefined as Error | undefined }));

vi.mock('$app/navigation', () => ({ goto: went }));
vi.mock('../notify', () => ({ notify: told }));
vi.mock('./cloud', async (importOriginal) => ({
	...(await importOriginal<typeof import('./cloud')>()),
	signedIn: async () => (session.signedIn ? {} : undefined),
}));
vi.mock('./worlds', () => ({
	createWorld: async () => {
		if (making.refusal) throw making.refusal;
		return 'world';
	},
}));
vi.mock('./demo', () => ({
	keepDemoWorld: async () => {
		if (making.refusal) throw making.refusal;
		return 'landing-world';
	},
}));

beforeEach(() => {
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
	});
	vi.stubGlobal('navigator', {
		storage: { persisted: async () => false, persist: async () => false },
	});
	session.signedIn = false;
	making.refusal = undefined;
	told.info.mockClear();
	told.error.mockClear();
	went.mockClear();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('protectStorage', () => {
	it('tells a guest, once, that their worlds are saved in this browser', async () => {
		await protectStorage();
		await protectStorage();
		expect(told.info).toHaveBeenCalledOnce();
		expect(told.info.mock.calls[0]?.[0]).toBe('Worlds are saved in this browser');
	});

	it('tells someone signed in nothing: their worlds are kept in the account', async () => {
		session.signedIn = true;
		await protectStorage();
		expect(told.info).not.toHaveBeenCalled();
	});
});

describe('startWorld', () => {
	it('shows no saving notice when it opens a blank world', async () => {
		await startWorld('blank');
		expect(told.info).not.toHaveBeenCalled();
		await startWorld('starter');
		await vi.waitFor(() => expect(told.info).toHaveBeenCalledOnce());
	});

	it('says why, and opens nothing, when the account owns as many cloud worlds as it may', async () => {
		making.refusal = new CloudError(
			'this account has as many cloud worlds as its plan allows',
			'54000',
			'maxWorlds',
		);
		await startWorld();
		const { title, description } = worldLimitNotice();
		expect(told.error).toHaveBeenCalledWith(title, { description });
		expect(went).not.toHaveBeenCalled();
	});

	it('says why, and opens nothing, when the account has made as many worlds as an hour allows', async () => {
		making.refusal = new CloudError(
			'this account has made as many worlds as an hour allows',
			'54000',
			'newWorlds',
		);
		await startWorld();
		expect(told.error).toHaveBeenCalledWith(AT_NEW_WORLD_RATE.title, {
			description: AT_NEW_WORLD_RATE.description,
		});
		expect(went).not.toHaveBeenCalled();
	});

	it('lets any other failure through', async () => {
		making.refusal = new CloudError('unreachable', '08006');
		await expect(startWorld()).rejects.toThrow('unreachable');
		expect(told.error).not.toHaveBeenCalled();
	});

	it('keeps the landing page’s world and opens it, refused as any new world is', async () => {
		await startWorld('landing');
		expect(went).toHaveBeenCalledWith('/w/landing-world');
		went.mockClear();
		making.refusal = new CloudError('at the limit', '54000', 'maxWorlds');
		await startWorld('landing');
		const { title, description } = worldLimitNotice();
		expect(told.error).toHaveBeenCalledWith(title, { description });
		expect(went).not.toHaveBeenCalled();
	});
});
