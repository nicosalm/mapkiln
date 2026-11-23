// The guest's world list, kept in IndexedDB next to the world documents (PLAN D21).
import { createStore, get, set } from 'idb-keyval';
import { z } from 'zod';

const DATABASE = 'mapkiln';
const STORE = 'worlds';
const LIST_KEY = 'list';

const WorldSummarySchema = z.object({
	id: z.string(),
	name: z.string(),
	createdAt: z.number(),
	updatedAt: z.number(),
	/** When a `.world` backup was last downloaded; absent if never. */
	backedUpAt: z.number().optional(),
});
export type WorldSummary = z.infer<typeof WorldSummarySchema>;

const ListSchema = z.array(WorldSummarySchema);

const store = () => createStore(DATABASE, STORE);

export async function listWorlds(): Promise<WorldSummary[]> {
	const parsed = ListSchema.safeParse(await get(LIST_KEY, store()));
	const worlds = parsed.success ? parsed.data : [];
	return worlds.toSorted((a, b) => b.updatedAt - a.updatedAt);
}

async function save(worlds: WorldSummary[]): Promise<void> {
	await set(LIST_KEY, worlds, store());
}

export async function findWorld(id: string): Promise<WorldSummary | undefined> {
	return (await listWorlds()).find((world) => world.id === id);
}

export async function addWorld(world: WorldSummary): Promise<void> {
	await save([world, ...(await listWorlds()).filter((existing) => existing.id !== world.id)]);
}

export async function updateWorld(
	id: string,
	changes: Partial<Omit<WorldSummary, 'id'>>,
): Promise<void> {
	await save(
		(await listWorlds()).map((world) => (world.id === id ? { ...world, ...changes } : world)),
	);
}

export async function removeWorld(id: string): Promise<void> {
	await save((await listWorlds()).filter((world) => world.id !== id));
}
