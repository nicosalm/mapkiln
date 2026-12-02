// A world's document in its room's SQLite: a log of Yjs updates, merged into one state once it
// grows long. A row holds at most 2 MB, so each update is kept in parts.
import * as Y from 'yjs';

/** Under SQLite's 2 MB limit on a row in a Durable Object. */
export const PART_BYTES = 1_000_000;
/** Updates logged before the log is merged into one state. */
export const MERGE_AFTER_UPDATES = 500;

interface PartRow extends Record<string, SqlStorageValue> {
	seq: number;
	data: ArrayBuffer;
}

export class DocStore {
	/** Bytes the stored log holds: the document's size once merged, an upper bound between. */
	bytes = 0;
	private updates = 0;
	private nextSeq = 0;

	constructor(private readonly sql: SqlStorage) {
		this.reset();
	}

	/** Starts again with nothing stored, as after the room's storage was deleted. */
	reset(): void {
		this.bytes = 0;
		this.updates = 0;
		this.nextSeq = 0;
		this.sql.exec(`create table if not exists doc_parts (
			seq integer not null,
			part integer not null,
			data blob not null,
			primary key (seq, part)
		)`);
	}

	/** Applies every stored update to `doc`. */
	load(doc: Y.Doc): void {
		let seq = -1;
		let parts: Uint8Array[] = [];
		const flush = () => {
			if (parts.length === 0) return;
			const update = joinParts(parts);
			Y.applyUpdate(doc, update);
			this.bytes += update.byteLength;
			this.updates += 1;
			parts = [];
		};
		for (const row of this.sql.exec<PartRow>(
			'select seq, data from doc_parts order by seq, part',
		)) {
			if (row.seq !== seq) flush();
			seq = row.seq;
			parts.push(new Uint8Array(row.data));
		}
		flush();
		this.nextSeq = seq + 1;
	}

	/** Keeps an update. Returns true when the log is long enough to merge. */
	append(update: Uint8Array): boolean {
		this.write(this.nextSeq, update);
		this.nextSeq += 1;
		this.bytes += update.byteLength;
		this.updates += 1;
		return this.updates > MERGE_AFTER_UPDATES;
	}

	/**
	 * Replaces the log with the document's whole state. The delete and the writes run with no
	 * await between them, so the Durable Object commits them together.
	 */
	merge(doc: Y.Doc): void {
		const state = Y.encodeStateAsUpdate(doc);
		this.sql.exec('delete from doc_parts');
		this.nextSeq = 0;
		this.write(this.nextSeq, state);
		this.nextSeq += 1;
		this.bytes = state.byteLength;
		this.updates = 1;
	}

	private write(seq: number, update: Uint8Array): void {
		for (let part = 0, start = 0; start < update.byteLength; part += 1, start += PART_BYTES) {
			this.sql.exec(
				'insert into doc_parts (seq, part, data) values (?, ?, ?)',
				seq,
				part,
				update.slice(start, start + PART_BYTES),
			);
		}
	}
}

function joinParts(parts: Uint8Array[]): Uint8Array {
	if (parts.length === 1) return parts[0] as Uint8Array;
	const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
	let offset = 0;
	for (const part of parts) {
		joined.set(part, offset);
		offset += part.byteLength;
	}
	return joined;
}
