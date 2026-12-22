import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { endSession, HOME, holdSignOut, signOut } from './sign-out';

const went = vi.hoisted(() => vi.fn(async () => {}));
const ended = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('$app/navigation', () => ({ goto: went }));
const cleared = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./session.svelte', () => ({ accountSession: { signOut: ended } }));
vi.mock('../worlds/cloud-copies', () => ({ clearCloudCopies: cleared }));

afterEach(() => {
	vi.clearAllMocks();
});

describe('signing out', () => {
	it('leads home, then ends the session', async () => {
		await signOut();
		expect(went).toHaveBeenCalledWith(HOME);
		expect(ended).toHaveBeenCalledOnce();
	});

	it('clears this browser’s copies of the account’s worlds once the session has ended', async () => {
		ended.mockImplementationOnce(async () => {
			expect(cleared).not.toHaveBeenCalled();
		});
		await signOut();
		await vi.waitFor(() => expect(cleared).toHaveBeenCalledOnce());
	});

	// Regression: Join and Sign in ended the session alone, and the account's worlds stayed in the browser.
	it('clears the copies where the session ends on a page that is not left', async () => {
		await endSession();
		expect(went).not.toHaveBeenCalled();
		expect(ended).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(cleared).toHaveBeenCalledOnce());
	});

	it('is done though the copies could not be cleared', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => logged.mockRestore());
		cleared.mockRejectedValueOnce(new Error('IndexedDB is gone'));
		await expect(signOut()).resolves.toBeUndefined();
		await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
	});

	// Regression: the account page stopped the way home to ask about unsaved changes, and the
	// session ended under its question.
	it('waits for a page that holds it, and goes once that page lets it', async () => {
		let unsaved = true;
		const release = holdSignOut(() => unsaved);
		onTestFinished(release);
		await signOut();
		expect(went).not.toHaveBeenCalled();
		expect(ended).not.toHaveBeenCalled();
		unsaved = false;
		await signOut();
		expect(ended).toHaveBeenCalledOnce();
	});

	it('forgets a page once it is released', async () => {
		holdSignOut(() => true)();
		await signOut();
		expect(ended).toHaveBeenCalledOnce();
	});
});
