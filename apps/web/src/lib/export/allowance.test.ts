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
		expect(sizeHeldBack(eightK, free, 'owner')).toBe('8K comes with Regular and Ultimate.');
		expect(sizeHeldBack(eightK, free, 'member')).toBe(
			'8K comes with Regular and Ultimate, on the owner’s plan.',
		);
		expect(sizeHeldBack(eightK, free, 'visitor')).toBe('Visitors export up to 4K.');
		expect(svgHeldBack('owner')).toBe('SVG export comes with Regular and Ultimate.');
		expect(svgHeldBack('member')).toBe(
			'SVG export comes with Regular and Ultimate, on the plan of this world’s owner.',
		);
		expect(svgHeldBack('visitor')).toBe('SVG export is for the people in a world.');
	});
});
