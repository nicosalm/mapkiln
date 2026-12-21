import type { DescriptionPart } from '@map/doc';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Block, plainText, readDescription } from './description-markdown';

const WICK = { mention: 'e_wick', name: 'Wick' } as const;
const read = (text: string) => readDescription([{ text }]);
const words = (text: string) => ({ kind: 'text', text }) as const;

describe('a description read as Markdown', () => {
	it('sets paragraphs apart by a blank line, and keeps a single line break within one', () => {
		expect(read('A ford town.\nOn the Ashwater.\n\nIts market is monthly.')).toEqual([
			{
				kind: 'paragraph',
				children: [words('A ford town.'), { kind: 'break' }, words('On the Ashwater.')],
			},
			{ kind: 'paragraph', children: [words('Its market is monthly.')] },
		]);
	});

	it('reads bold and italic, and a mention inside them', () => {
		expect(
			readDescription([{ text: 'The **old** bridge to *' }, WICK, { text: '* stands.' }]),
		).toEqual([
			{
				kind: 'paragraph',
				children: [
					words('The '),
					{ kind: 'strong', children: [words('old')] },
					words(' bridge to '),
					{ kind: 'em', children: [{ kind: 'mention', part: WICK }] },
					words(' stands.'),
				],
			},
		]);
		expect(read('_quiet_ and **_both_**')).toEqual([
			{
				kind: 'paragraph',
				children: [
					{ kind: 'em', children: [words('quiet')] },
					words(' and '),
					{ kind: 'strong', children: [{ kind: 'em', children: [words('both')] }] },
				],
			},
		]);
	});

	it('leaves marks that open nothing as they were typed', () => {
		for (const text of [
			'2 * 3 * 4',
			'a ** b',
			'snake_case_name',
			'one * two',
			'**unclosed',
			'a*',
			'\\*kept\\*',
		])
			expect(plainText(read(text), ({ name }) => name)).toBe(text.replaceAll('\\*', '*'));
	});

	it('reads headings, bulleted and numbered lists, each list ending at a blank line or another kind', () => {
		const blocks = read(
			'## History\n- Founded at the ford\n* Walled\n1. First\n2) Second\n\nAfter.',
		);
		expect(blocks.map((block) => block.kind)).toEqual(['heading', 'list', 'list', 'paragraph']);
		expect(blocks[1]).toEqual({
			kind: 'list',
			ordered: false,
			items: [[words('Founded at the ford')], [words('Walled')]],
		});
		expect(blocks[2]).toEqual({
			kind: 'list',
			ordered: true,
			items: [[words('First')], [words('Second')]],
		});
		expect(read('#hashtag')).toEqual([{ kind: 'paragraph', children: [words('#hashtag')] }]);
	});

	it('never loses a word or a mention, whatever is typed', () => {
		const part = fc.oneof(
			fc.stringMatching(/^[a-z *_#\-\n\\1.]{0,30}$/).map((text): DescriptionPart => ({ text })),
			fc.constant<DescriptionPart>(WICK),
		);
		fc.assert(
			fc.property(fc.array(part, { maxLength: 6 }), (parts) => {
				const blocks: Block[] = readDescription(parts);
				const plain = plainText(blocks, ({ name }) => name);
				const letters = (text: string) => text.replace(/[^a-zA-Z]/g, '');
				const typed = parts.map((each) => ('text' in each ? each.text : each.name)).join('');
				expect(letters(plain)).toBe(letters(typed));
			}),
		);
	});
});
