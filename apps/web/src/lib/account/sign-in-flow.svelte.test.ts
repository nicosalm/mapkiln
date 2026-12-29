import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { notify } from '../notify';
import { SIGNUPS_PAUSED_COPY, SignInFlow } from './sign-in-flow.svelte';
import { confirmAttempt, lastUsedMethod } from './sign-in-methods';

const RETURN_URL = 'https://mapkiln.test/sign-in?next=%2Fworlds';
const CAPTCHA = 'captcha-token';

function fakeAuth(overrides: Record<string, unknown> = {}) {
	const ok = vi.fn().mockResolvedValue({ data: {}, error: null });
	const auth = {
		signInWithOtp: ok,
		verifyOtp: vi.fn().mockResolvedValue({ data: {}, error: null }),
		signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
		signInWithPasskey: vi.fn().mockResolvedValue({ data: {}, error: null }),
		...overrides,
	};
	const flow = new SignInFlow(
		{ auth } as unknown as SupabaseClient,
		() => RETURN_URL,
		async () => CAPTCHA,
	);
	return { auth, flow };
}

beforeEach(() => {
	localStorage.clear();
	sessionStorage.clear();
});

describe('sign-in flow', () => {
	it('sends a code with the bot check’s token and then asks for it', async () => {
		const { auth, flow } = fakeAuth();
		await flow.sendCode('  ada@example.com ');
		expect(auth.signInWithOtp).toHaveBeenCalledWith({
			email: 'ada@example.com',
			options: { shouldCreateUser: true, captchaToken: CAPTCHA },
		});
		expect(flow.step).toEqual({ kind: 'code', email: 'ada@example.com' });
		await flow.verifyCode('12 34 56');
		expect(auth.verifyOtp).toHaveBeenCalledWith({
			email: 'ada@example.com',
			token: '123456',
			type: 'email',
		});
		expect(flow.error).toBeUndefined();
	});

	// Regression: a new code sent from the code step changed nothing on the page.
	it('says a new code was sent, and only when one is sent again', async () => {
		const said = vi.spyOn(notify, 'success').mockImplementation(() => 0);
		onTestFinished(() => {
			said.mockRestore();
		});
		const { flow } = fakeAuth();
		await flow.sendCode('ada@example.com');
		expect(said).not.toHaveBeenCalled();
		await flow.sendCode('ada@example.com');
		expect(said).toHaveBeenCalledExactlyOnceWith('New code sent', {
			description: 'Check ada@example.com.',
		});
	});

	it('says a code is being sent while it is, apart from signing in', async () => {
		let answer: (value: { data: object; error: null }) => void = () => {};
		const { flow } = fakeAuth({
			signInWithOtp: vi.fn(() => new Promise((resolve) => (answer = resolve))),
		});
		const sent = flow.sendCode('ada@example.com');
		await vi.waitFor(() => expect(flow.sending).toBe(true));
		expect(flow.busy).toBe(true);
		answer({ data: {}, error: null });
		await sent;
		expect(flow.sending).toBe(false);
		const signingIn = flow.verifyCode('123456');
		expect(flow.busy).toBe(true);
		expect(flow.sending).toBe(false);
		await signingIn;
	});

	it('says plainly what went wrong, and stays on the step', async () => {
		const { flow } = fakeAuth({
			verifyOtp: vi.fn().mockResolvedValue({ data: {}, error: { code: 'otp_expired' } }),
		});
		await flow.sendCode('ada@example.com');
		await flow.verifyCode('000000');
		expect(flow.error).toMatch(/expired/);
		expect(flow.step.kind).toBe('code');
		flow.back();
		expect(flow.step).toEqual({ kind: 'choose' });
		expect(flow.error).toBeUndefined();
	});

	it('falls back to a general message for an error it does not know, or a throw', async () => {
		const { flow } = fakeAuth({
			signInWithOtp: vi.fn().mockRejectedValue(new Error('network')),
		});
		await flow.sendCode('ada@example.com');
		expect(flow.error).toBe('Could not sign in. Try again.');
		expect(flow.busy).toBe(false);
	});

	it('says new accounts are paused where that is why a code was not sent, and only then', async () => {
		const failing = (code: string) => ({
			auth: { signInWithOtp: async () => ({ data: {}, error: { code } }) },
		});
		const flowOf = (code: string, paused: boolean) =>
			new SignInFlow(
				failing(code) as unknown as ConstructorParameters<typeof SignInFlow>[0],
				() => RETURN_URL,
				undefined,
				async () => paused,
			);
		const said = async (code: string, paused: boolean) => {
			const flow = flowOf(code, paused);
			await flow.sendCode('new@example.com');
			return flow.error;
		};
		expect(await said('unexpected_failure', true)).toBe(SIGNUPS_PAUSED_COPY);
		expect(await said('unexpected_failure', false)).toBe('Could not sign in. Try again.');
		expect(await said('over_email_send_rate_limit', true)).toMatch(/a moment ago/);
	});

	it('sends a provider back to the page it started on', async () => {
		const { auth, flow } = fakeAuth();
		await flow.withProvider('github');
		expect(auth.signInWithOAuth).toHaveBeenCalledWith({
			provider: 'github',
			options: { redirectTo: RETURN_URL },
		});
	});

	it('says nothing when the person closes the passkey prompt', async () => {
		const cancelled = { name: 'NotAllowedError', code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY' };
		const { flow } = fakeAuth({
			signInWithPasskey: vi.fn().mockResolvedValue({ data: {}, error: cancelled }),
		});
		await flow.withPasskey();
		expect(flow.error).toBeUndefined();
	});

	it('marks the way that signed in as last used, and not one that failed', async () => {
		const failing = fakeAuth({
			signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: { code: 'x' } }),
		});
		await failing.flow.withProvider('google');
		confirmAttempt();
		expect(lastUsedMethod()).toBeUndefined();
		const { flow } = fakeAuth();
		await flow.withProvider('github');
		confirmAttempt();
		expect(lastUsedMethod()).toBe('github');
	});

	it('gives the app’s code to the account’s authenticator factor, and says when it is wrong', async () => {
		const challengeAndVerify = vi.fn().mockResolvedValue({ data: {}, error: null });
		const mfa = {
			listFactors: vi.fn().mockResolvedValue({ data: { totp: [{ id: 'factor-1' }] }, error: null }),
			challengeAndVerify,
		};
		const { flow } = fakeAuth({ mfa });
		await flow.verifySecondFactor('123 456');
		expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-1', code: '123456' });
		expect(flow.error).toBeUndefined();
		challengeAndVerify.mockResolvedValue({
			data: null,
			error: { code: 'mfa_verification_failed' },
		});
		await flow.verifySecondFactor('000000');
		expect(flow.error).toMatch(/incorrect/);
	});
});
