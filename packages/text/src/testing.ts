// Every face, read from this package's files: for tests that run in Node.
import { readFile } from 'node:fs/promises';
import { type FaceSet, loadFaces } from './face';

let loaded: Promise<FaceSet> | undefined;

export function testFaces(): Promise<FaceSet> {
	loaded ??= loadFaces(async (file) => {
		const bytes = await readFile(new URL(`../fonts/${file}`, import.meta.url));
		return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
	});
	return loaded;
}
