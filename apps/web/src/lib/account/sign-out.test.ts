import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { HOME, holdSignOut, signOut } from './sign-out';

const went = vi.hoisted(() => vi.fn(async () => {}));
const ended = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('$app/navigation', () => ({ goto: went }));
vi.mock('./session.svelte', () => ({ accountSession: { signOut: ended } }));

afterEach(() => {
	vi.clearAllMocks();
});

describe('signing out', () => {
	it('leads home, then ends the session', async () => {
		await signOut();
		expect(went).toHaveBeenCalledWith(HOME);
		expect(ended).toHaveBeenCalledOnce();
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
