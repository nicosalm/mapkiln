// What each plan holds, a row to a thing (PLAN D87): the rows of Pricing's cards, and those that
// Supporter adds, which thank a new one (D162). The values come from the plans themselves.
import type { Entitlements, Feature } from '../account/entitlements';
import { largestPng, TIER_ENTITLEMENTS } from '../account/limits';

export interface PlanRow {
	feature: string;
	value: (held: Entitlements) => string;
}

const UNLIMITED = 'Unlimited';
const has = (held: Entitlements, feature: Feature) => held.features.includes(feature);
const count = (most: number | null) => (most === null ? UNLIMITED : String(most));

export const PLAN_ROWS: readonly PlanRow[] = [
	{ feature: 'Tools, styles and typefaces', value: () => 'All' },
	{ feature: 'Cloud worlds', value: (held) => count(held.maxWorlds) },
	{ feature: 'Editors per world', value: (held) => count(held.maxEditors) },
	{ feature: 'Viewers', value: () => UNLIMITED },
	{
		feature: 'PNG export',
		value: (held) => {
			const largest = largestPng(held);
			return largest ? `Up to ${largest}` : 'Any size';
		},
	},
	{ feature: 'SVG export', value: (held) => (has(held, 'exportSvg') ? 'Yes' : 'No') },
	{
		feature: 'Version history',
		value: (held) => (held.historyDays === null ? UNLIMITED : `${held.historyDays} days`),
	},
	{ feature: 'Commercial use', value: (held) => (has(held, 'commercialUse') ? 'Yes' : 'No') },
];

const { free, supporter } = TIER_ENTITLEMENTS;

/** The rows in which Supporter holds more than the free plan. */
export const SUPPORTER_ADDS: readonly PlanRow[] = PLAN_ROWS.filter(
	(row) => row.value(supporter) !== row.value(free),
);
