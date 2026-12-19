// What a policy's page tells its sections (`policy-page.svelte`): the list of them, which gives
// each its number, and whether the page numbers them.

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
