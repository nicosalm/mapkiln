import { describe, expect, it } from 'vitest';
import type { Entitlements } from '../account/entitlements';
import {
	allowanceOf,
	EVERYTHING,
	largestAllowed,
	sizeAllowed,
	sizeHeldBack,
	svgHeldBack,
} from './allowance';
import { IMAGE_SIZES } from './export';

const FREE: Entitlements = {
	maxWorlds: 3,
	maxEditors: 2,
	historyDays: 7,
	exportPngPx: 4096,
	features: [],
};
const PAID: Entitlements = { ...FREE, exportPngPx: 8192, features: ['exportSvg'] };
const [twoK, fourK, eightK] = IMAGE_SIZES;

describe('what a world may be exported as', () => {
	it('follows the plan read: the widest image and whether as SVG', () => {
		expect(allowanceOf(FREE)).toEqual({ maxPngPx: 4096, svg: false });
		expect(allowanceOf(PAID)).toEqual({ maxPngPx: 8192, svg: true });
		expect(allowanceOf({ ...PAID, exportPngPx: null })).toEqual({ maxPngPx: null, svg: true });
	});

	it('holds nothing back where no plan could be read', () => {
		expect(allowanceOf(undefined)).toBe(EVERYTHING);
		expect(IMAGE_SIZES.every((size) => sizeAllowed(EVERYTHING, size))).toBe(true);
	});

	it('takes each size up to the widest allowed, that one included', () => {
		const free = allowanceOf(FREE);
		expect([twoK, fourK, eightK].map((size) => sizeAllowed(free, size))).toEqual([
			true,
			true,
			false,
		]);
		expect(largestAllowed(free)).toBe(fourK);
		expect(largestAllowed(allowanceOf(PAID))).toBe(eightK);
		expect(largestAllowed({ maxPngPx: 1024, svg: false })).toBeUndefined();
	});

	it('says whose plan a limit is: the owner’s own, the owner’s for someone else in the world, none for a visitor', () => {
		const free = allowanceOf(FREE);
		expect(sizeHeldBack(eightK, free, 'owner')).toEqual({
			why: '8K comes with Supporter.',
			upgradable: true,
		});
		expect(sizeHeldBack(eightK, free, 'member', free)).toEqual({
			why: '8K is available when the world’s owner has Supporter.',
			upgradable: true,
		});
		expect(sizeHeldBack(eightK, free, 'visitor')).toEqual({
			why: 'Visitors can export images up to 4K.',
			upgradable: false,
		});
		expect(svgHeldBack('owner').why).toBe('SVG export comes with Supporter.');
		expect(svgHeldBack('member', free).why).toBe(
			'SVG export is available when the world’s owner has Supporter.',
		);
		expect(svgHeldBack('visitor').why).toBe('Only members of this world can export SVG.');
	});

	// Regression: a Supporter in a friend's world was told that 8K comes with Supporter.
	it('offers Supporter to nobody who has it, nor to one whose plan could not be read', () => {
		const free = allowanceOf(FREE);
		for (const own of [allowanceOf(PAID), undefined]) {
			expect(sizeHeldBack(eightK, free, 'member', own)).toEqual({
				why: 'The plan of this world’s owner allows images up to 4K.',
				upgradable: false,
			});
			expect(svgHeldBack('member', own)).toEqual({
				why: 'The plan of this world’s owner does not include SVG export.',
				upgradable: false,
			});
		}
	});
});
