// What a policy's page tells its sections (`policy-page.svelte`): the list of them, which gives
// each its number, and whether the page numbers them; and how a policy's text is set.

import { SITE_TEXT } from '../../styles/type.js';

/** The context key a policy's page sets and its sections read. */
export const POLICY_SECTIONS = Symbol('policy-sections');

export interface PolicySections {
	sections: readonly { id: string }[];
	numbered: boolean;
}

/** A section's number on its page, from 1; none where the page numbers nothing or lists it not. */
export function sectionNumber(of: PolicySections | undefined, id: string): number | undefined {
	if (!of?.numbered) return undefined;
	const index = of.sections.findIndex((section) => section.id === id);
	return index < 0 ? undefined : index + 1;
}

const LISTS =
	'[&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-6 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-6';
const LINKS =
	'[&_a]:focus-visible:ring-focus-ring/50 [&_a]:rounded-sm [&_a]:underline [&_a]:decoration-1 [&_a]:underline-offset-4 [&_a]:outline-none [&_a]:focus-visible:ring-3';
/** The site's face has no bold: what a paragraph leads with is set in its semibold. */
const LEADS = '[&_strong]:font-semibold';
/** A policy's running text, its paragraphs, lists and links set alike in every section and before the first. */
export const POLICY_TEXT = `${SITE_TEXT} ${LISTS} ${LINKS} ${LEADS}`;
