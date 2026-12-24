// Changes made to worlds from their list: one at a time, each followed by the list read again.
import type { Entitlements } from '../account/entitlements';
import { TRY_AGAIN } from '../failures';
import { notify } from '../notify';
import { newWorldRefusal } from './cloud';

export class WorldChanges {
	/** Whether a change is under way: no other is begun until it is done. */
	busy = $state(false);

	constructor(
		private readonly relist: () => Promise<void>,
		/** What the account's plan includes, if it is known. */
		private readonly held: () => Entitlements | undefined = () => undefined,
	) {}

	/**
	 * Makes a change and lists the worlds again; says what could not be done where it could not,
	 * naming a limit it was refused at. True where the change was made, whether or not the list
	 * could be read again: a list that could not leaves the last one shown.
	 */
	async run(apply: () => Promise<void>, failure: string): Promise<boolean> {
		if (this.busy) return false;
		this.busy = true;
		try {
			try {
				await apply();
			} catch (error) {
				const refusal = newWorldRefusal(error, this.held());
				if (refusal) notify.error(refusal.title, { description: refusal.description });
				else notify.error(failure, { description: TRY_AGAIN });
				return false;
			}
			await this.relist().catch((error: unknown) =>
				console.error('Listing the worlds again failed', error),
			);
			return true;
		} finally {
			this.busy = false;
		}
	}
}
