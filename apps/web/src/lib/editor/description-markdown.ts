// A description's words read as a small part of Markdown (PLAN D139): paragraphs, line breaks,
// headings, lists, bold and italic. No links, images or HTML: a mention is a description's only
// link. What it gives is a tree of plain values that the page draws as elements, never as markup,
// so nothing typed can become HTML. Mentions stay whole parts, and may stand inside bold or a list.
import type { DescriptionPart } from '@map/doc';

export type Inline =
	| { kind: 'text'; text: string }
	| { kind: 'mention'; part: Extract<DescriptionPart, { mention: string }> }
	| { kind: 'strong'; children: Inline[] }
	| { kind: 'em'; children: Inline[] }
	| { kind: 'break' };

export type Block =
	| { kind: 'paragraph'; children: Inline[] }
	| { kind: 'heading'; children: Inline[] }
	| { kind: 'list'; ordered: boolean; items: Inline[][] };

/** A line's pieces before they are read: runs of its words, and the mentions among them. */
type Piece = { text: string } | Extract<DescriptionPart, { mention: string }>;

const HEADING = /^#{1,3}[ \t]+/;
const BULLET = /^[-*][ \t]+/;
const NUMBERED = /^\d{1,9}[.)][ \t]+/;
/** What a backslash keeps as itself rather than as a mark. */
const ESCAPABLE = new Set(['\\', '*', '_', '#', '-']);

/** A description as blocks of what it says. */
export function readDescription(parts: readonly DescriptionPart[]): Block[] {
	const blocks: Block[] = [];
	let paragraph: Piece[][] = [];
	let list: { ordered: boolean; items: Inline[][] } | undefined;
	const endParagraph = () => {
		if (paragraph.length === 0) return;
		const children: Inline[] = [];
		paragraph.forEach((line, i) => {
			if (i > 0) children.push({ kind: 'break' });
			children.push(...readInline(line));
		});
		blocks.push({ kind: 'paragraph', children });
		paragraph = [];
	};
	const endList = () => {
		if (list) blocks.push({ kind: 'list', ...list });
		list = undefined;
	};
	for (const line of linesOf(parts)) {
		const head = line[0] && 'text' in line[0] ? line[0].text : '';
		if (line.every((piece) => 'text' in piece && piece.text.trim() === '')) {
			endParagraph();
			endList();
			continue;
		}
		const heading = head.match(HEADING);
		const bullet = head.match(BULLET);
		const numbered = head.match(NUMBERED);
		if (heading) {
			endParagraph();
			endList();
			blocks.push({ kind: 'heading', children: readInline(dropLead(line, heading[0].length)) });
		} else if (bullet || numbered) {
			endParagraph();
			const ordered = !bullet;
			if (list && list.ordered !== ordered) endList();
			list ??= { ordered, items: [] };
			list.items.push(readInline(dropLead(line, (bullet ?? numbered)?.[0].length ?? 0)));
		} else {
			endList();
			paragraph.push(line);
		}
	}
	endParagraph();
	endList();
	return blocks;
}

/** What a description says, its marks taken away: for a screen reader, and for a glance at it. */
export function plainText(
	blocks: readonly Block[],
	nameOf: (part: Extract<DescriptionPart, { mention: string }>) => string,
): string {
	const inline = (children: readonly Inline[]): string =>
		children
			.map((child) => {
				if (child.kind === 'text') return child.text;
				if (child.kind === 'mention') return nameOf(child.part);
				if (child.kind === 'break') return '\n';
				return inline(child.children);
			})
			.join('');
	return blocks
		.map((block) =>
			block.kind === 'list'
				? block.items.map((item) => inline(item)).join('\n')
				: inline(block.children),
		)
		.join('\n\n');
}

function linesOf(parts: readonly DescriptionPart[]): Piece[][] {
	const lines: Piece[][] = [[]];
	for (const part of parts) {
		if (!('text' in part)) {
			lines.at(-1)?.push(part);
			continue;
		}
		part.text.split('\n').forEach((text, i) => {
			if (i > 0) lines.push([]);
			if (text) lines.at(-1)?.push({ text });
		});
	}
	return lines;
}

function dropLead(line: readonly Piece[], length: number): Piece[] {
	const [first, ...rest] = line;
	if (!first || !('text' in first)) return [...line];
	const text = first.text.slice(length);
	return text ? [{ text }, ...rest] : rest;
}

/** One character of a line, or one of its mentions, as the inline reading walks them. */
type Token =
	| { char: string; escaped: boolean }
	| { mention: Extract<DescriptionPart, { mention: string }> };

function tokensOf(line: readonly Piece[]): Token[] {
	const tokens: Token[] = [];
	for (const piece of line) {
		if (!('text' in piece)) {
			tokens.push({ mention: piece });
			continue;
		}
		const chars = [...piece.text];
		for (let i = 0; i < chars.length; i++) {
			const char = chars[i] ?? '';
			const next = chars[i + 1];
			if (char === '\\' && next !== undefined && ESCAPABLE.has(next)) {
				tokens.push({ char: next, escaped: true });
				i++;
			} else tokens.push({ char, escaped: false });
		}
	}
	return tokens;
}

const isMark = (token: Token | undefined, char: string) =>
	!!token && 'char' in token && token.char === char && !token.escaped;
const isSpace = (token: Token | undefined) => !token || ('char' in token && /\s/.test(token.char));
const isWordChar = (token: Token | undefined) =>
	!!token && ('mention' in token || /[\p{L}\p{N}]/u.test(token.char));

/**
 * Where an emphasis opened at `from` by `mark` (one or two characters long) closes, if it does:
 * the next such mark with words between, none of them at either end a space. An underscore
 * inside a word (snake_case) is no mark.
 */
function closingOf(tokens: readonly Token[], from: number, mark: string): number | undefined {
	const width = mark.length;
	const inner = tokens[from + width];
	if (isSpace(inner)) return undefined;
	if (mark === '_' && isWordChar(tokens[from - 1])) return undefined;
	for (let at = from + width + 1; at + width <= tokens.length; at++) {
		if (![...mark].every((char, k) => isMark(tokens[at + k], char))) continue;
		if (width === 1 && (isMark(tokens[at + 1], mark) || isMark(tokens[at - 1], mark))) continue;
		if (isSpace(tokens[at - 1])) continue;
		if (mark === '_' && isWordChar(tokens[at + 1])) continue;
		return at;
	}
	return undefined;
}

function readInline(line: readonly Piece[]): Inline[] {
	return readTokens(tokensOf(line));
}

function readTokens(tokens: readonly Token[]): Inline[] {
	const out: Inline[] = [];
	const word = (text: string) => {
		const last = out.at(-1);
		if (last?.kind === 'text') last.text += text;
		else out.push({ kind: 'text', text });
	};
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (!token) continue;
		if ('mention' in token) {
			out.push({ kind: 'mention', part: token.mention });
			continue;
		}
		const strong =
			isMark(token, '*') && isMark(tokens[i + 1], '*') ? closingOf(tokens, i, '**') : undefined;
		if (strong !== undefined) {
			out.push({ kind: 'strong', children: readTokens(tokens.slice(i + 2, strong)) });
			i = strong + 1;
			continue;
		}
		const lone =
			(isMark(token, '*') || isMark(token, '_')) &&
			!isMark(tokens[i + 1], token.char) &&
			!isMark(tokens[i - 1], token.char);
		const single = lone ? closingOf(tokens, i, token.char) : undefined;
		if (single !== undefined) {
			out.push({ kind: 'em', children: readTokens(tokens.slice(i + 1, single)) });
			i = single;
			continue;
		}
		word(token.char);
	}
	return out;
}
