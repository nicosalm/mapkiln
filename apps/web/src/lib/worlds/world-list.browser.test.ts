import { describe, expect, it } from 'vitest';
import { addWorld, holdsWorlds, listWorlds, removeWorld } from './world-list';

describe('the guest’s world list', () => {
	it('notes whether this browser holds a world as the list is written and read', async () => {
		const id = crypto.randomUUID();
		await addWorld({ id, name: 'Held', createdAt: 1, updatedAt: 1 });
		expect(holdsWorlds()).toBe(true);
		await removeWorld(id);
		expect(holdsWorlds()).toBe((await listWorlds()).length > 0);
	});
});
