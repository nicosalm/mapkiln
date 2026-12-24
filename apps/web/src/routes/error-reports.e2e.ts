// What the built app tells of its errors, and to whom (PLAN D153). With no error server named, as
// here by default, nothing is read or sent. To run the rest, set `ERROR_REPORTS_DSN` in
// `.dev.vars` to one on this machine, such as `http://key@localhost:4199/1`, and give the tests
// the same: `ERROR_REPORTS_DSN=... pnpm --filter web test:e2e error-reports`.
import { createServer } from 'node:http';
import { expect, type Page, test } from '@playwright/test';

const DSN = process.env.ERROR_REPORTS_DSN;
/** What stands in the reporter's script alone, whose name is a digest. */
const REPORTER = 'sentry_key';
const WORLD_ID = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const VIEW_TOKEN = 'q8ZrT2mWc5Lx0NvKd7Yp3HsB';
const TYPED = 'Zephyrhold';
/** Longer than the reporter waits for a quiet moment. */
const SETTLED_MS = 5_000;

/** Makes the app's own code throw where nothing catches it, as it sets the dark theme. */
async function failToDarken(page: Page): Promise<void> {
	const button = page.getByRole('button', { name: 'Dark theme' });
	await expect(button).toBeVisible();
	await page.evaluate((typed) => {
		const { add } = DOMTokenList.prototype;
		DOMTokenList.prototype.add = function (...names) {
			if (names.includes('dark'))
				throw new TypeError(`Cannot darken "${typed}" at ${location.href}`);
			add.apply(this, names);
		};
	}, TYPED);
	const thrown = page.waitForEvent('pageerror');
	await button.click();
	expect((await thrown).message).toContain(TYPED);
}

test('reads and sends nothing where no error server is named', async ({ page }) => {
	test.skip(!!DSN, 'an error server is named');
	const asked: string[] = [];
	const scripts: Promise<string>[] = [];
	page.on('request', (request) => asked.push(request.url()));
	page.on('response', (response) => {
		if (response.url().endsWith('.js')) scripts.push(response.text());
	});
	await page.goto('/pricing');
	await failToDarken(page);
	await page.waitForTimeout(SETTLED_MS);
	expect(asked.filter((url) => url.includes('/envelope/'))).toEqual([]);
	expect(scripts.length).toBeGreaterThan(0);
	for (const script of await Promise.all(scripts)) expect(script).not.toContain(REPORTER);
});

test('posts one report of an error, with no token, id or typed word in it', async ({ page }) => {
	test.skip(!DSN, 'needs an error server on this machine: see above');
	const { hostname, port, pathname } = new URL(DSN as string);
	const received: { path: string; headers: string; body: string }[] = [];
	const server = createServer((request, response) => {
		let body = '';
		request.on('data', (chunk) => {
			body += chunk;
		});
		request.on('end', () => {
			received.push({ path: request.url ?? '', headers: JSON.stringify(request.headers), body });
			response.setHeader('access-control-allow-origin', '*').end('{}');
		});
	});
	await new Promise<void>((resolve) => server.listen(Number(port), hostname, resolve));
	try {
		await page.goto(`/w/${WORLD_ID}?from=ada@example.com#view=${VIEW_TOKEN}`);
		await failToDarken(page);
		await expect.poll(() => received.length).toBeGreaterThan(0);
		await page.waitForTimeout(SETTLED_MS);
		const thrown = received.filter(({ body }) => body.includes('TypeError'));
		expect(thrown).toHaveLength(1);
		for (const { path, headers, body } of received) {
			for (const secret of [WORLD_ID, VIEW_TOKEN, TYPED, 'ada@example.com']) {
				expect(path + headers + body).not.toContain(secret);
			}
		}
		expect(thrown[0]?.path).toContain(`/api${pathname}/envelope/`);
		const report = JSON.parse(thrown[0]?.body.split('\n')[2] ?? '');
		expect(report).toMatchObject({
			environment: 'local',
			transaction: '/w/[id]',
			tags: { part: 'browser' },
			exception: { values: [{ type: 'TypeError', mechanism: { handled: false } }] },
		});
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
});
