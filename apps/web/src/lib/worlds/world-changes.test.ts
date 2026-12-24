import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIER_ENTITLEMENTS } from '../account/limits';
import { CloudError, worldLimitNotice } from './cloud';
import { WorldChanges } from './world-changes.svelte';

const told = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../notify', () => ({ notify: told }));

/** The SQLSTATE a refusal at a plan's limit comes with. */
const AT_LIMIT_CODE = '54000';

beforeEach(() => {
	told.error.mockClear();
});

describe('worldLimitNotice', () => {
	it('offers Supporter on the free plan, and not to an account that holds as many worlds already', () => {
		expect(worldLimitNotice(TIER_ENTITLEMENTS.free).description).toContain('Supporter');
		expect(worldLimitNotice().description).toContain('Supporter');
		expect(worldLimitNotice(TIER_ENTITLEMENTS.supporter).description).not.toContain('Supporter');
	});
});

describe('WorldChanges', () => {
	it('makes a change, lists the worlds again and says it was made', async () => {
		const relist = vi.fn(async () => {});
		const changes = new WorldChanges(relist);
		expect(await changes.run(async () => {}, 'Could not rename this world')).toBe(true);
		expect(relist).toHaveBeenCalledOnce();
		expect(told.error).not.toHaveBeenCalled();
		expect(changes.busy).toBe(false);
	});

	it('is busy while a change is under way, and begins no other until it is done', async () => {
		let finish: () => void = () => {};
		const changes = new WorldChanges(async () => {});
		const apply = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		const first = changes.run(apply, 'Could not delete this world');
		expect(changes.busy).toBe(true);
		expect(await changes.run(apply, 'Could not delete this world')).toBe(false);
		expect(apply).toHaveBeenCalledOnce();
		finish();
		expect(await first).toBe(true);
		expect(changes.busy).toBe(false);
	});

	// Regression: a change that was made was said to have failed when the list could not be read again.
	it('says a change was made where only listing the worlds again failed', async () => {
		vi.spyOn(console, 'error').mockImplementationOnce(() => {});
		const changes = new WorldChanges(async () => {
			throw new Error('offline');
		});
		expect(await changes.run(async () => {}, 'Could not move this world to the trash')).toBe(true);
		expect(told.error).not.toHaveBeenCalled();
	});

	it('says what could not be done, and lists nothing again', async () => {
		const relist = vi.fn(async () => {});
		const changes = new WorldChanges(relist);
		const failed = await changes.run(async () => {
			throw new Error('refused');
		}, 'Could not restore this world');
		expect(failed).toBe(false);
		expect(told.error).toHaveBeenCalledWith('Could not restore this world', {
			description: 'Try again.',
		});
		expect(relist).not.toHaveBeenCalled();
		expect(changes.busy).toBe(false);
	});

	// Regression: restoring from the trash at the world limit said only that it could not be done.
	it('names the limit a change was refused at', async () => {
		const changes = new WorldChanges(async () => {});
		await changes.run(async () => {
			throw new CloudError('at limit', AT_LIMIT_CODE, 'maxWorlds');
		}, 'Could not restore this world');
		const { title, description } = worldLimitNotice();
		expect(told.error).toHaveBeenCalledWith(title, { description });
	});
});
