// The bot check's token (PLAN D95). Turnstile gives one token at a time and each is good for one
// request, so the flow takes the token it is about to spend and the widget is reset for the next.

/** How long a request waits for the check before saying it did not pass. */
export const CAPTCHA_WAIT_MS = 15_000;

export class CaptchaTokens {
	private token: string | undefined;
	private waiting: ((token: string) => void)[] = [];
	/** Set by the widget: asks it for the next token once one is spent. */
	resetWidget: () => void = () => {};

	/** A fresh token from the widget. */
	give(token: string): void {
		this.token = token;
		for (const resolve of this.waiting.splice(0)) resolve(token);
	}

	/** The token went stale before it was used. */
	expire(): void {
		this.token = undefined;
	}

	/** The token to spend on the next request, waiting for the widget if it has none yet. */
	async take(waitMs = CAPTCHA_WAIT_MS): Promise<string | undefined> {
		const token =
			this.token ??
			(await new Promise<string | undefined>((resolve) => {
				const timer = setTimeout(() => resolve(undefined), waitMs);
				this.waiting.push((given) => {
					clearTimeout(timer);
					resolve(given);
				});
			}));
		this.token = undefined;
		if (token) this.resetWidget();
		return token;
	}
}
