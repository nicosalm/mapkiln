import { describe, expect, it, vi } from 'vitest';
import { CaptchaTokens } from './captcha';

const SHORT_WAIT_MS = 20;

describe('captcha tokens', () => {
	it('spends each token once and asks the widget for the next', async () => {
		const tokens = new CaptchaTokens();
		tokens.resetWidget = vi.fn();
		tokens.give('a');
		expect(await tokens.take()).toBe('a');
		expect(tokens.resetWidget).toHaveBeenCalledOnce();
		const next = tokens.take();
		tokens.give('b');
		expect(await next).toBe('b');
	});

	it('does not spend a token that expired', async () => {
		const tokens = new CaptchaTokens();
		tokens.give('a');
		tokens.expire();
		expect(await tokens.take(SHORT_WAIT_MS)).toBeUndefined();
	});

	it('gives up after waiting, so a blocked check is reported rather than hanging', async () => {
		const tokens = new CaptchaTokens();
		tokens.resetWidget = vi.fn();
		expect(await tokens.take(SHORT_WAIT_MS)).toBeUndefined();
		expect(tokens.resetWidget).not.toHaveBeenCalled();
	});
});
