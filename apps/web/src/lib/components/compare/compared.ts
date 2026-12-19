// The map makers MapKiln is compared with, each on a page of its own (PLAN D132): what the
// footer, the sitemap and a page's head need of each. What each page says is in
// `comparisons.ts`, kept out of here so the footer on every page carries none of it.

export const COMPARED = [
	{
		path: '/compare/inkarnate',
		name: 'Inkarnate',
		short: 'Inkarnate',
		summary:
			'In Inkarnate you paint textures and place each piece of art by hand. In MapKiln you paint the land, and it draws the coast, rivers and relief, redrawing them as the land changes.',
	},
	{
		path: '/compare/wonderdraft',
		name: 'Wonderdraft',
		short: 'Wonderdraft',
		summary:
			'Wonderdraft is a desktop app you buy once and draw in by hand. MapKiln runs in the browser, is free to start, and draws the rivers and relief from the land you paint.',
	},
	{
		path: '/compare/azgaar',
		name: 'Azgaar’s Fantasy Map Generator',
		short: 'Azgaar',
		summary:
			'Azgaar’s Fantasy Map Generator generates a whole world for you to edit. MapKiln draws the world you paint, working out its coast, rivers and relief as you go.',
	},
] as const;

export type ComparedProduct = (typeof COMPARED)[number];
export type ComparePath = ComparedProduct['path'];

export const COMPARE_PATHS: readonly ComparePath[] = COMPARED.map((product) => product.path);

/** A comparison's name, as its page is headed and its link previewed. */
export const comparisonName = (product: ComparedProduct, site: string) =>
	`${site} vs ${product.name}`;
