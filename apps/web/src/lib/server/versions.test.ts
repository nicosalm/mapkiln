import { versionObject } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
import { VERSION_FORM } from '../worlds/versions';
import {
	readVersion,
	readVersionUpload,
	storeVersion,
	VERSION_MAX_BYTES,
	type VersionBlobs,
	type VersionUpload,
} from './versions';

const WORLD = '00000000-0000-4000-8000-000000000001';
const SCHEMA = 4;

function memoryBlobs(): VersionBlobs & { data: Map<string, Uint8Array> } {
	const data = new Map<string, Uint8Array>();
	return {
		data,
		put: (async (key: string, value: Uint8Array) => {
			data.set(key, value);
		}) as unknown as VersionBlobs['put'],
		get: (async (key: string) =>
			data.has(key) ? { body: data.get(key) } : null) as unknown as VersionBlobs['get'],
		delete: (async (keys: string | string[]) => {
			for (const key of [keys].flat()) data.delete(key);
		}) as unknown as VersionBlobs['delete'],
	};
}

/** Postgres as one person sees it: the versions they may list, and what keeping one answers. */
function person(listed: string[] | 'refused', kept: { code?: string } | null = null) {
	const calls: { name: string; args: Record<string, unknown> }[] = [];
	const rpc = async (name: string, args: Record<string, unknown>) => {
		calls.push({ name, args });
		if (name === 'world_history') {
			return listed === 'refused'
				? { data: null, error: { code: '42501' } }
				: { data: listed.map((id) => ({ id })), error: null };
		}
		return { data: null, error: kept };
	};
	return { client: { rpc } as unknown as SupabaseClient, calls };
}

function form(fields: Record<string, string | Uint8Array>): FormData {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		data.set(key, typeof value === 'string' ? value : new Blob([value as BlobPart]));
	}
	return data;
}

const STATE = new Uint8Array([1, 2, 3]);
const upload = (name?: string): VersionUpload => ({
	kind: name ? 'named' : 'restore',
	name,
	schemaVersion: SCHEMA,
	state: STATE,
});

describe('readVersionUpload', () => {
	const fields = { [VERSION_FORM.schema]: String(SCHEMA), [VERSION_FORM.state]: STATE };

	it('reads a version kept by name, its name trimmed, and one kept before a restore, nameless', async () => {
		expect(
			await readVersionUpload(
				form({ ...fields, [VERSION_FORM.kind]: 'named', [VERSION_FORM.name]: '  Spring  ' }),
			),
		).toEqual({ kind: 'named', name: 'Spring', schemaVersion: SCHEMA, state: STATE });
		expect(
			await readVersionUpload(
				form({ ...fields, [VERSION_FORM.kind]: 'restore', [VERSION_FORM.name]: 'ignored' }),
			),
		).toEqual({ kind: 'restore', name: undefined, schemaVersion: SCHEMA, state: STATE });
	});

	it('reads nothing that would not make a version', async () => {
		for (const bad of [
			{ ...fields, [VERSION_FORM.kind]: 'daily' },
			{ ...fields, [VERSION_FORM.kind]: 'named', [VERSION_FORM.name]: '   ' },
			{
				...fields,
				[VERSION_FORM.kind]: 'named',
				[VERSION_FORM.name]: 'x'.repeat(WORLD_NAME_MAX_LENGTH + 1),
			},
			{ ...fields, [VERSION_FORM.kind]: 'restore', [VERSION_FORM.schema]: '0' },
			{ ...fields, [VERSION_FORM.kind]: 'restore', [VERSION_FORM.state]: new Uint8Array() },
			{
				...fields,
				[VERSION_FORM.kind]: 'restore',
				[VERSION_FORM.state]: new Uint8Array(VERSION_MAX_BYTES + 1),
			},
		]) {
			expect(await readVersionUpload(form(bad))).toBeUndefined();
		}
	});
});

describe('storeVersion', () => {
	it('writes the state, then lists it under its own id', async () => {
		const blobs = memoryBlobs();
		const { client, calls } = person([]);
		const stored = await storeVersion(blobs, client, WORLD, upload('Spring'));
		if (typeof stored === 'string') throw new Error(stored);
		expect(blobs.data.get(versionObject(WORLD, stored.id))).toEqual(STATE);
		expect(calls.map(({ name }) => name)).toEqual(['world_history', 'add_world_version']);
		expect(calls[1]).toEqual({
			name: 'add_world_version',
			args: {
				p_world_id: WORLD,
				p_id: stored.id,
				p_kind: 'named',
				p_name: 'Spring',
				p_doc_bytes: STATE.byteLength,
				p_schema_version: SCHEMA,
			},
		});
	});

	// Regression: the state was written before anyone was asked, so anyone could have R2 written to.
	it('writes nothing for someone who may not edit the world', async () => {
		const blobs = memoryBlobs();
		let written = 0;
		const put = blobs.put;
		blobs.put = ((...args: Parameters<typeof put>) => {
			written += 1;
			return put(...args);
		}) as typeof put;
		const { client, calls } = person('refused');
		expect(await storeVersion(blobs, client, WORLD, upload('Spring'))).toBe('forbidden');
		expect(written).toBe(0);
		expect(calls.map(({ name }) => name)).toEqual(['world_history']);
	});

	it('leaves nothing in R2 where Postgres refuses it, and tells the day’s limit apart', async () => {
		const blobs = memoryBlobs();
		expect(await storeVersion(blobs, person([], { code: '42501' }).client, WORLD, upload())).toBe(
			'forbidden',
		);
		expect(await storeVersion(blobs, person([], { code: '54000' }).client, WORLD, upload())).toBe(
			'limit',
		);
		expect(blobs.data.size).toBe(0);
	});
});

describe('readVersion', () => {
	it('reads a version its world lists to the person, and no other', async () => {
		const blobs = memoryBlobs();
		const listed = 'a0000000-0000-4000-8000-000000000001';
		const unlisted = 'a0000000-0000-4000-8000-000000000002';
		for (const id of [listed, unlisted]) await blobs.put(versionObject(WORLD, id), STATE);
		const { client } = person([listed]);
		expect((await readVersion(blobs, client, WORLD, listed))?.body).toEqual(STATE);
		expect(await readVersion(blobs, client, WORLD, unlisted)).toBeUndefined();
		expect(await readVersion(blobs, person('refused').client, WORLD, listed)).toBeUndefined();
	});
});
