// The marks on the people a world shows an avatar for (PLAN D91), asked of the app's server, which
// alone knows who is staff. They are asked for again only when someone is shown who was not there
// at the last answer, such as a person who just joined.
import { isMark, type Mark } from '../account/marks';

export function worldMarksPath(worldId: string): string {
	return `/api/worlds/${worldId}/marks`;
}

export class WorldMarks {
	#marks = $state<ReadonlyMap<string, Mark>>(new Map());
	/** Everyone asked about, or answered for, so far. */
	readonly #asked = new Set<string>();
	/** Only the newest read is taken, so an answer that arrives late never undoes a newer one. */
	#reads = 0;

	constructor(
		readonly worldId: string,
		private readonly send: typeof fetch = fetch,
	) {}

	of(userId: string): Mark | undefined {
		return this.#marks.get(userId);
	}

	/** The people shown now: their marks are asked for if any of them was not asked about before. */
	async meet(userIds: Iterable<string>): Promise<void> {
		let newcomer = false;
		for (const id of userIds) {
			if (this.#asked.has(id)) continue;
			this.#asked.add(id);
			newcomer = true;
		}
		if (newcomer) await this.read();
	}

	private async read(): Promise<void> {
		const read = ++this.#reads;
		const response = await this.send(worldMarksPath(this.worldId)).catch(() => undefined);
		const body = response?.ok
			? ((await response.json().catch(() => undefined)) as { people?: unknown } | undefined)
			: undefined;
		if (read !== this.#reads || !Array.isArray(body?.people)) return;
		const marks = new Map<string, Mark>();
		for (const person of body.people as { id?: unknown; mark?: unknown }[]) {
			if (typeof person?.id !== 'string') continue;
			this.#asked.add(person.id);
			if (isMark(person.mark)) marks.set(person.id, person.mark);
		}
		this.#marks = marks;
	}
}
