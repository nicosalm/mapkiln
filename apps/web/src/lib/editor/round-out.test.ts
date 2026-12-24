import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { folded } from './find';
import { countsOf, ISSUE_KINDS, type IssueKind, issuesOf, type Rounded } from './round-out';

const thing = (id: string, name: string, over: Partial<Rounded> = {}): Rounded => ({
	id,
	name,
	noun: 'town',
	unplaced: false,
	crowded: false,
	detailed: true,
	brokenLinks: [],
	...over,
});

const kindsOf = (things: readonly Rounded[]) =>
	issuesOf(things).map(({ kind, entityId }) => `${kind} ${entityId}`);

describe('issuesOf', () => {
	it('finds no issue in a placed, fitting, uniquely named thing with Details', () => {
		expect(issuesOf([thing('a', 'Holt'), thing('b', 'Varn')])).toEqual([]);
	});

	it('describes each issue in one sentence', () => {
		const issues = issuesOf([
			thing('a', 'Holt', { crowded: true }),
			thing('b', 'Varn', { detailed: false, noun: 'forest' }),
			thing('c', 'Mere', { unplaced: true, noun: 'lake' }),
			thing('d', 'Kest', { brokenLinks: [{ label: 'Capital', name: 'Oldport' }], noun: 'realm' }),
		]);
		expect(issues.map(({ title, noun, note }) => `${title}, ${noun}: ${note}`)).toEqual([
			'Mere, Lake: The lake is no longer on the map.',
			'Kest, Realm: Capital: Oldport was removed.',
			'Holt, Town: Its name does not fit on the map.',
			'Varn, Forest: Its Details are empty.',
		]);
	});

	it('treats names as duplicates regardless of case, accents and surrounding spaces', () => {
		const issues = issuesOf([thing('a', 'Ålesund'), thing('b', ' alesund '), thing('c', 'Holt')]);
		expect(issues.map(({ entityId, note }) => `${entityId}: ${note}`)).toEqual([
			'b: 1 other has the same name.',
			'a: 1 other has the same name.',
		]);
	});

	it('counts the others when more than two things share a name', () => {
		const issues = issuesOf([thing('a', 'Holt'), thing('b', 'Holt'), thing('c', 'Holt')]);
		expect(issues.map(({ note }) => note)).toEqual(Array(3).fill('2 others have the same name.'));
	});

	it('reports an unplaced name as unplaced only', () => {
		const lost = thing('a', 'Holt', { unplaced: true, crowded: true, detailed: false });
		expect(kindsOf([lost, thing('b', 'Holt')])).toEqual(['unplaced a', 'duplicate b']);
	});

	it('reports each broken link separately', () => {
		const brokenLinks = [
			{ label: 'Capital', name: 'Oldport' },
			{ label: 'Part of', name: 'Kest' },
		];
		const issues = issuesOf([thing('a', 'Holt', { brokenLinks })]);
		expect(issues.map(({ key }) => key)).toEqual(['link:a:Capital', 'link:a:Part of']);
	});

	it('sorts by kind, then by name', () => {
		const empty = { detailed: false };
		const issues = kindsOf([
			thing('z', 'Zell', empty),
			thing('a', 'Arn', { ...empty, crowded: true }),
			thing('m', 'arn'),
		]);
		expect(issues).toEqual(['crowded a', 'duplicate a', 'duplicate m', 'empty a', 'empty z']);
	});

	it('lists unnamed things after duplicate names and before empty Details, in the order given', () => {
		const issues = issuesOf(
			[thing('a', 'Holt', { detailed: false }), thing('b', 'holt')],
			[
				{ id: 'lake:1:2', noun: 'lake' },
				{ id: 'forest:3:4', noun: 'forest' },
			],
		);
		expect(issues.map(({ kind, title, noun, note }) => `${kind} ${title}|${noun}|${note}`)).toEqual(
			[
				'duplicate Holt|Town|1 other has the same name.',
				'duplicate holt|Town|1 other has the same name.',
				'unnamed Lake||It has no name.',
				'unnamed Forest||It has no name.',
				'empty Holt|Town|Its Details are empty.',
			],
		);
		expect(issues[2]).toMatchObject({ key: 'unnamed:lake:1:2', unnamedId: 'lake:1:2' });
		expect(issues[2]?.entityId).toBeUndefined();
	});

	it('counts the issues of each kind', () => {
		const issues = issuesOf([
			thing('a', 'Holt', { crowded: true, detailed: false }),
			thing('b', 'Varn', { detailed: false }),
		]);
		expect(countsOf(issues)).toEqual({
			unplaced: 0,
			link: 0,
			crowded: 1,
			duplicate: 0,
			unnamed: 0,
			empty: 2,
		});
	});

	const things = fc.uniqueArray(
		fc.record({
			id: fc.string({ minLength: 1, maxLength: 4 }),
			name: fc.constantFrom('Holt', 'holt', 'Varn', 'Mere', 'Älv', 'alv'),
			noun: fc.constantFrom('town', 'forest', 'river'),
			unplaced: fc.boolean(),
			crowded: fc.boolean(),
			detailed: fc.boolean(),
			brokenLinks: fc.uniqueArray(
				fc.record({ label: fc.constantFrom('Capital', 'Part of'), name: fc.constant('Oldport') }),
				{ selector: ({ label }) => label, maxLength: 2 },
			),
		}),
		{ selector: ({ id }) => id, maxLength: 12 },
	);
	const order = new Map<IssueKind, number>(ISSUE_KINDS.map(({ id }, index) => [id, index]));

	it('gives every issue a unique key, a thing from the world, and its kind’s place in the order', () => {
		fc.assert(
			fc.property(things, (world) => {
				const issues = issuesOf(world);
				expect(new Set(issues.map(({ key }) => key)).size).toBe(issues.length);
				const ids = new Set(world.map(({ id }) => id));
				expect(issues.every(({ entityId }) => entityId !== undefined && ids.has(entityId))).toBe(
					true,
				);
				const ranks = issues.map(({ kind }) => order.get(kind) ?? -1);
				expect(ranks).toEqual(ranks.toSorted((a, b) => a - b));
				const counts = countsOf(issues);
				expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(issues.length);
			}),
		);
	});

	it('reports exactly the kinds that apply to each thing', () => {
		fc.assert(
			fc.property(things, (world) => {
				const issues = issuesOf(world);
				for (const each of world) {
					const kinds = issues
						.filter(({ entityId }) => entityId === each.id)
						.map(({ kind }) => kind);
					const shared = world.some(
						(other) => other.id !== each.id && folded(other.name) === folded(each.name),
					);
					const expected: IssueKind[] = each.unplaced
						? ['unplaced']
						: [
								...each.brokenLinks.map((): IssueKind => 'link'),
								...(each.crowded ? (['crowded'] as const) : []),
								...(shared ? (['duplicate'] as const) : []),
								...(each.detailed ? [] : (['empty'] as const)),
							];
					expect(kinds).toEqual(expected);
				}
			}),
		);
	});

	it('returns the same issues for any order of the things', () => {
		fc.assert(
			fc.property(things, (world) => {
				expect(issuesOf(world.toReversed())).toEqual(issuesOf(world));
			}),
		);
	});
});
