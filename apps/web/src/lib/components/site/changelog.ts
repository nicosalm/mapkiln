// What each release of MapKiln brought, newest first, as the Changelog page lists it: a release's
// changes grouped by the part of MapKiln they are in, each in a line.

export interface ChangelogGroup {
	label: string;
	changes: readonly string[];
}

export interface Release {
	version: string;
	/** The day it is released, in ISO 8601 (`2026-12-18`). */
	date: string;
	groups: readonly ChangelogGroup[];
}

export const RELEASES: readonly Release[] = [
	{
		version: '1.0.0',
		date: '2026-12-18',
		groups: [
			{
				label: 'Editor',
				changes: [
					'Paint land, relief, forests and water, and the coast, rivers and terrain follow from them.',
					'Peaks to place, size and make volcanoes.',
					'Settlements, sites and roads that find their way across the land, with bends to drag.',
					'Names set where they read best, or placed by hand, with descriptions that mention other places.',
					'Realms and areas painted over the land, their borders drawn from them.',
					'Undo for every change, and a key for every tool.',
				],
			},
			{
				label: 'Styles',
				changes: [
					'Four map styles, Atlas, Ink, Parchment and Canvas, each in light and dark.',
					'A new world can begin with a continent generated from its seed.',
				],
			},
			{
				label: 'Export',
				changes: [
					'Images up to 8K and SVG files, with a frame, a title, a north arrow and a scale.',
					'A world file to back a world up or move it.',
				],
			},
			{
				label: 'Sharing',
				changes: [
					'Worlds kept in your account and edited with others at the same time.',
					'Invites by link or email to edit or to view, and a public link to view.',
					'Version history: a version kept each day a world is edited, and versions you name.',
				],
			},
			{
				label: 'Gallery',
				changes: ['List a world in the gallery, vote for others and report what breaks the rules.'],
			},
			{
				label: 'Accounts',
				changes: [
					'Sign in by a code sent by email, with Google, GitHub or a passkey, and two-factor.',
					'Export everything you have in one archive, or delete your account.',
				],
			},
		],
	},
];
