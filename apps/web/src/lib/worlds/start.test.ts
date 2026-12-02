import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { protectStorage } from './start';

const session = vi.hoisted(() => ({ signedIn: false }));
const told = vi.hoisted(() => ({ info: vi.fn() }));

vi.mock('$app/navigation', () => ({ goto: async () => {} }));
vi.mock('../notify', () => ({ notify: told }));
vi.mock('./cloud', () => ({ signedIn: async () => (session.signedIn ? {} : undefined) }));
vi.mock('./worlds', () => ({ createWorld: async () => 'world' }));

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
	told.info.mockClear();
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
