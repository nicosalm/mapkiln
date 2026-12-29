import '../../routes/layout.css';
import { createSession, createWorldDoc, paintStroke, type Session } from '@map/doc';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import * as Y from 'yjs';
import { VERSIONS_PER_WORLD_PER_DAY } from '../account/limits';
import { notify } from '../notify';
import PagePart from '../testing/page-part.svelte';
import { TOO_MANY_VERSIONS, VERSION_FORM } from '../worlds/versions';
import { WorldMarks } from '../worlds/world-marks.svelte';
import type { OpenWorld } from '../worlds/worlds';
import VersionHistory from './version-history.svelte';

const WORLD_ID = 'w1';
const HOUR_MS = 60 * 60 * 1000;
const INIT = {
	engineVersion: 1,
	seed: 7,
	surface: { kind: 'flat' as const, width: 800_000, height: 400_000, quantum: 10 },
	surfaceDefault: 'water' as const,
	units: 'km' as const,
	packs: ['builtin:fantasy'],
	defaultStyle: 'builtin:ink',
};

function paint(session: Session, id: string, x: number) {
	paintStroke(session, {
		id,
		target: { layer: 'surface', value: 'land' },
		shape: [Float64Array.from([x, 0, x + 50_000, 0, x + 50_000, 50_000, x, 50_000])],
		corridorM: 2_000,
		roughness: 1,
		now: 0,
	});
}

const strokes = (doc: Y.Doc) =>
	(
		(doc.getMap('paint').get('pl_surface') as Y.Map<Y.Array<{ id: string }>>)
			.get('ops')
			?.toArray() ?? []
	).map(({ id }) => id);

/** Postgres's history: a version by name, kept by Ada, and one of the room's. */
function history(named: string, at: number) {
	return [
		{
			id: named,
			kind: 'named',
			name: 'Before the war',
			created_at: new Date(at).toISOString(),
			created_by: 'ada',
			creator_name: 'Ada Lane',
			creator_avatar_url: null,
			creator_avatar_hidden: false,
		},
		{
			id: 'v-daily',
			kind: 'daily',
			name: null,
			created_at: new Date(at - HOUR_MS).toISOString(),
			created_by: null,
			creator_name: null,
			creator_avatar_url: null,
			creator_avatar_hidden: null,
		},
	];
}

async function shown(
	marks?: WorldMarks,
	{
		atLimit = false,
		failWith,
		selfId,
		keptDays,
		rows = [],
	}: {
		atLimit?: boolean;
		failWith?: Error;
		selfId?: string;
		keptDays?: number | null;
		/** More versions the world has, older than the two every test lists. */
		rows?: Record<string, unknown>[];
	} = {},
) {
	const doc = createWorldDoc(INIT);
	const session = createSession(doc, 'ada');
	paint(session, 'op_kept', 0);
	const version = Y.encodeStateAsUpdate(doc);
	paint(session, 'op_since', 100_000);
	const rpc = vi.fn(async () => ({
		data: [...history('v-named', Date.now()), ...rows],
		error: null,
	}));
	const sent: { method: string; form?: FormData }[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (_url: string, init?: RequestInit) => {
			const method = init?.method ?? 'GET';
			sent.push({ method, form: init?.body instanceof FormData ? init.body : undefined });
			if (method === 'GET') return new Response(version as BodyInit);
			if (failWith) throw failWith;
			return atLimit
				? new Response(null, { status: TOO_MANY_VERSIONS })
				: new Response(JSON.stringify({ id: crypto.randomUUID() }));
		}),
	);
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
		vi.unstubAllGlobals();
	});
	const world = { summary: { id: WORLD_ID }, doc, session } as unknown as OpenWorld;
	await render(PagePart, {
		target,
		props: {
			component: VersionHistory,
			props: { world, client: { rpc } as unknown as SupabaseClient, marks, selfId, keptDays },
		},
	});
	const versions = page.getByRole('list', { name: 'Versions' });
	await expect.element(versions.getByText('Before the war')).toBeVisible();
	return { doc, rpc, sent, versions };
}

describe('version history', () => {
	it('says how long versions are kept where the plan keeps them for a time', async () => {
		await shown(undefined, { keptDays: 30 });
		await expect.element(page.getByText('Versions are kept for 30 days.')).toBeVisible();
	});

	it('says nothing of it where the plan keeps them all', async () => {
		await shown(undefined, { keptDays: null });
		expect(page.getByText(/are kept for/).elements()).toHaveLength(0);
	});

	it('names a version kept before someone’s edits for them, and says your own are yours', async () => {
		const at = Date.now();
		const keptBefore = (id: string, by: string, name: string, hoursAgo: number) => ({
			id,
			kind: 'daily',
			name: null,
			created_at: new Date(at - hoursAgo * HOUR_MS).toISOString(),
			created_by: by,
			creator_name: name,
			creator_photo: null,
		});
		const { versions } = await shown(undefined, {
			selfId: 'ada',
			rows: [keptBefore('v-bob', 'bob', 'Bob Stone', 1), keptBefore('v-ada', 'ada', 'Ada Lane', 2)],
		});
		const rows = versions
			.getByRole('button')
			.elements()
			.map((row) => row.querySelector('span span')?.textContent?.trim());
		expect(rows).toEqual([
			'Current',
			'Before the war',
			'Daily',
			'Before Bob Stone’s edits',
			'Before your edits',
		]);
		await expect
			.element(page.getByText('A version is saved each day before each person’s first edit.'))
			.toBeVisible();
	});

	it('names who saved a version, with the mark their avatar carries', async () => {
		const send = vi.fn(
			async () => new Response(JSON.stringify({ people: [{ id: 'ada', mark: 'staff' }] })),
		);
		const { versions } = await shown(new WorldMarks(WORLD_ID, send));
		await expect
			.element(
				versions.getByRole('button', { name: /Before the war.*Saved by Ada Lane, MapKiln staff/ }),
			)
			.toBeVisible();
		expect(send).toHaveBeenCalledOnce();
	});

	it('lists the world as it stands, then its versions newest first with who kept each, and passes axe', async () => {
		const { versions } = await shown();
		const rows = versions
			.getByRole('button')
			.elements()
			.map((row) => row.textContent?.trim().split(/\s+/)[0]);
		expect(rows).toEqual(['Current', 'Before', 'Daily']);
		await expect
			.element(versions.getByRole('button', { name: /Current/ }))
			.toHaveAttribute('aria-pressed', 'true');
		expect(page.getByRole('button', { name: 'Restore this version' }).elements()).toHaveLength(0);
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('saves a version by name from the keyboard, and lists the versions again', async () => {
		const { rpc, sent } = await shown();
		await page.getByRole('button', { name: 'Save version as...' }).click();
		await expect.element(page.getByLabelText('Version name')).toHaveFocus();
		await userEvent.keyboard('  Spring thaw {Enter}');
		await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
		const [saved] = sent;
		expect(saved?.method).toBe('POST');
		expect(saved?.form?.get(VERSION_FORM.kind)).toBe('named');
		expect(saved?.form?.get(VERSION_FORM.name)).toBe('Spring thaw');
		await expect.element(page.getByRole('button', { name: 'Save version as...' })).toBeVisible();
	});

	it('lets Escape give up a name without the key going on to close the panel', async () => {
		const { sent } = await shown();
		const heard = vi.fn();
		window.addEventListener('keydown', heard);
		onTestFinished(() => window.removeEventListener('keydown', heard));
		await page.getByRole('button', { name: 'Save version as...' }).click();
		await userEvent.keyboard('Half a name');
		heard.mockClear();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('button', { name: 'Save version as...' })).toBeVisible();
		expect(heard).not.toHaveBeenCalled();
		expect(sent).toEqual([]);
	});

	it('restores a version chosen from the keyboard, once the world as it stands is kept', async () => {
		const { doc, sent, versions } = await shown();
		expect(strokes(doc)).toEqual(['op_kept', 'op_since']);
		(versions.getByRole('button', { name: /Before the war/ }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await page.getByRole('button', { name: 'Restore this version' }).click();
		await vi.waitFor(() => expect(strokes(doc)).toEqual(['op_kept']));
		expect(sent.map(({ method, form }) => [method, form?.get(VERSION_FORM.kind) ?? null])).toEqual([
			['GET', null],
			['POST', 'restore'],
		]);
		await expect
			.element(versions.getByRole('button', { name: /Current/ }))
			.toHaveAttribute('aria-pressed', 'true');
	});
	// Regression: a restore refused at the day's limit of versions was put down to a moment's trouble.
	it('says why a version is not restored at the day’s limit, and changes nothing', async () => {
		const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
		onTestFinished(() => {
			said.mockRestore();
		});
		const { doc, versions } = await shown(undefined, { atLimit: true });
		await versions.getByRole('button', { name: /Before the war/ }).click();
		await page.getByRole('button', { name: 'Restore this version' }).click();
		await vi.waitFor(() => expect(said).toHaveBeenCalledOnce());
		expect(said.mock.calls[0]?.[0]).toBe('Daily version limit reached');
		expect(said.mock.calls[0]?.[1]?.description).toContain(
			`${VERSIONS_PER_WORLD_PER_DAY} versions a day`,
		);
		expect(strokes(doc)).toEqual(['op_kept', 'op_since']);
	});
	// Regression: a failed restore showed the raw error text.
	it('uses standard wording when a restore fails', async () => {
		const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
		onTestFinished(() => {
			said.mockRestore();
		});
		const { doc, versions } = await shown(undefined, {
			failWith: new TypeError('Failed to fetch'),
		});
		await versions.getByRole('button', { name: /Before the war/ }).click();
		await page.getByRole('button', { name: 'Restore this version' }).click();
		await vi.waitFor(() => expect(said).toHaveBeenCalledOnce());
		expect(said.mock.calls[0]).toEqual([
			'Could not restore the version',
			{ description: 'Nothing was changed. Try again.' },
		]);
		expect(strokes(doc)).toEqual(['op_kept', 'op_since']);
	});
});
