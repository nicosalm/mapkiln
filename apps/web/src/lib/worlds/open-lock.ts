// Which worlds are open in this browser, in any tab, told by a Web Lock each open world holds. The
// browser lets go of a tab's locks when the tab closes, however it closes. Deleting a document
// another tab has open closes that tab's database, and its later edits are lost.

const lockName = (worldId: string) => `mapkiln:open:${worldId}`;
const locks = (): LockManager | undefined => globalThis.navigator?.locks;

/** Holds a world as open. Returns the function that lets go of it. */
export async function holdOpen(worldId: string): Promise<() => void> {
	const manager = locks();
	if (!manager) return () => {};
	return new Promise((resolve) => {
		manager
			.request(
				lockName(worldId),
				{ mode: 'shared' },
				() => new Promise<void>((release) => resolve(() => release())),
			)
			// A world opens whether or not the browser grants its lock.
			.catch(() => resolve(() => {}));
	});
}

/** Runs `change` while no tab has the world open. False where one does, or where the browser cannot say. */
export async function whileClosed(worldId: string, change: () => Promise<void>): Promise<boolean> {
	const manager = locks();
	if (!manager) return false;
	return manager.request(lockName(worldId), { ifAvailable: true }, async (lock) => {
		if (!lock) return false;
		await change();
		return true;
	});
}
