// What the History panel says of each change (PLAN D151), and how it lays the session's steps
// out: from what the document says a step wrote, and from the tree the steps make.
import type { OthersChange, StepSummary, UndoStep } from '@map/doc';
import type { PieceLook } from '@map/engine';
import { type ContentPack, STYLE_PACKS, WORLD_SETTINGS } from '@map/packs';
import type { Typeface } from '@map/text';
import { type DistanceUnits, UNIT_LABELS } from './scale';
import { MENU_PARTS, PART_LABELS, PIECE_LOOK_NAMES, TYPEFACE_NAMES } from './style-parts';

/** The state before any change of this session. */
export const HISTORY_START = 'Opened';
/** A change the document tells nothing more of. */
const UNTOLD = 'Edited';
/** Who made a change whose writer is not known. */
export const SOMEONE = 'Someone';

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** What a class of the world's pack is called, in a sentence. */
function classWords(
	classes: readonly { id: string; label: string }[] | undefined,
	id: unknown,
): string | undefined {
	return classes?.find((each) => each.id === id)?.label.toLowerCase();
}

function painted({ how, which, value }: StepSummary, content: ContentPack | undefined): string {
	if (how === 'removed') return 'Removed a stroke';
	if (which === undefined) return 'Painted terrain';
	if (which === 'surface')
		return isRecord(value) && value.surface === 'water' ? 'Painted water' : 'Painted land';
	if (which === 'political') return value === null ? 'Erased part of a realm' : 'Painted a realm';
	const layer = which === 'relief' ? 'relief' : 'cover';
	if (value === null) return `Erased some ${layer}`;
	const painted = isRecord(value) ? classWords(content?.[layer], value[layer]) : undefined;
	return `Painted ${painted ?? layer}`;
}

/** The decorations a step's value says are shown. */
function partsOf(value: unknown): readonly unknown[] {
	return isRecord(value) && Array.isArray(value.parts) ? value.parts : [];
}

/**
 * The world's own values, each said as its control in Style settings or World settings names
 * it. `shownBefore` is the decorations shown before the step, where its own way says: one
 * turned on or off is then said by itself.
 */
function set({ which, value }: StepSummary, shownBefore?: readonly unknown[]): string {
	if (which === 'defaultStyle') {
		return `Map style: ${STYLE_PACKS.find(({ id }) => id === value)?.name ?? value}`;
	}
	if (which === 'pieceLook') return `Pieces: ${PIECE_LOOK_NAMES[value as PieceLook] ?? value}`;
	if (which === 'typeface') return `Typeface: ${TYPEFACE_NAMES[value as Typeface] ?? value}`;
	if (which === 'units') return `Units: ${UNIT_LABELS[value as DistanceUnits] ?? value}`;
	if (which === 'subtitle') return value ? `Subtitle: ${String(value)}` : 'Removed subtitle';
	if (which === 'description')
		return value ? 'Edited world description' : 'Removed world description';
	if (which === 'surface') return 'Resized world';
	if (which === 'sheet') {
		const shown = partsOf(value);
		if (shownBefore) {
			const turned = MENU_PARTS.filter(
				(part) => shown.includes(part) !== shownBefore.includes(part),
			);
			const [only] = turned;
			if (turned.length === 1 && only) {
				return `${shown.includes(only) ? 'Showed' : 'Hid'} ${PART_LABELS[only].toLowerCase()}`;
			}
		}
		const parts = MENU_PARTS.filter((part) => shown.includes(part)).map(
			(part) => PART_LABELS[part],
		);
		return `Decorations: ${parts.length > 0 ? parts.join(', ') : 'None'}`;
	}
	return UNTOLD;
}

function words(
	summary: StepSummary,
	content: ContentPack | undefined,
	shownBefore?: readonly unknown[],
): string {
	const { what, how, name, which, value } = summary;
	if (what === 'paint') return painted(summary, content);
	if (what === 'meta') return set(summary, shownBefore);
	if (what === 'setting') {
		const label = WORLD_SETTINGS.find(({ id }) => id === which)?.label;
		if (!label) return 'Changed world settings';
		return value === undefined || value === null ? `Reset ${label}` : `Changed ${label}`;
	}
	if (what === 'peak') return 'Edited a peak';
	if (what === 'field') return 'Changed fields';
	if (what === 'entity') {
		if (how === 'removed') return 'Removed a name';
		return how === 'added' ? `Named ${name}` : `Edited ${name}`;
	}
	const kind =
		(which === 'route' ? classWords(content?.routes.classes, value) : undefined) ??
		which ??
		'feature';
	if (how === 'removed') return `Removed a ${kind}`;
	if (how === 'changed') return `Edited ${name ?? `a ${kind}`}`;
	if (name) return `Added ${name}`;
	return which === 'route' ? `Drew a ${kind}` : `Added a ${kind}`;
}

/**
 * What a step did, in the words of the world's content pack where it names what was painted or
 * drawn. Given the decorations shown before it, a step that turned one on or off says which.
 */
export function stepWords(
	step: UndoStep,
	content?: ContentPack,
	shownBefore?: readonly unknown[],
): string {
	if (step.parent === undefined) return HISTORY_START;
	return step.summary ? words(step.summary, content, shownBefore) : UNTOLD;
}

/** What someone else did while the world stood at a step: the same thing done several times running is said once. */
export interface OthersRow {
	/** Who did it, where that is known. */
	by: OthersChange['by'];
	words: string;
	times: number;
	/** When it was last done. */
	at: number | undefined;
}

export function othersRows(others: readonly OthersChange[], content?: ContentPack): OthersRow[] {
	const rows: OthersRow[] = [];
	for (const { summary, by, at } of others) {
		const said = words(summary, content);
		const last = rows.at(-1);
		if (last && last.by?.id === by?.id && last.words === said) {
			last.times += 1;
			last.at = at;
		} else rows.push({ by, words: said, times: 1, at });
	}
	return rows;
}

/**
 * A step as the panel lists it, with where it stands among the branches: the steps are read
 * down the page, the branch made last runs straight on, and each branch left behind is set in
 * by one column under the step it left from.
 */
export interface HistoryRow {
	step: UndoStep;
	/** The column its mark stands in: none for the trunk, one more for each branch it lies within. */
	column: number;
	/** Whether the step is on the way from the start to where the world stands. */
	onWay: boolean;
	/** Whether it begins a branch left behind: its line comes from the column before it. */
	branches: boolean;
	/** Whether a step follows it in its own column. */
	continues: boolean;
	/** The columns before its own whose branch runs on past this row. */
	through: readonly number[];
	/**
	 * The decorations shown before the step, as the steps on its own way left them; none where
	 * no step before it set them, since what the world opened with is not the session's to know.
	 */
	shownBefore: readonly unknown[] | undefined;
}

export function historyRows(steps: readonly UndoStep[], at: number): HistoryRow[] {
	const byId = new Map(steps.map((step) => [step.id, step]));
	const way = new Set<number>();
	for (
		let step = byId.get(at);
		step;
		step = step.parent === undefined ? undefined : byId.get(step.parent)
	) {
		way.add(step.id);
	}
	const rows: HistoryRow[] = [];
	const visit = (
		step: UndoStep,
		column: number,
		through: readonly number[],
		branches: boolean,
		shownBefore: readonly unknown[] | undefined,
	) => {
		const children = step.children.flatMap((id) => byId.get(id) ?? []);
		rows.push({
			step,
			column,
			onWay: way.has(step.id),
			branches,
			continues: children.length > 0,
			through,
			shownBefore,
		});
		const { summary } = step;
		const shown =
			summary?.what === 'meta' && summary.which === 'sheet' ? partsOf(summary.value) : shownBefore;
		const last = children.at(-1);
		for (const child of children) {
			if (child === last) visit(child, column, through, false, shown);
			else visit(child, column + 1, [...through, column], true, shown);
		}
	};
	const [root] = steps;
	if (root) visit(root, 0, [], false, undefined);
	return rows;
}
