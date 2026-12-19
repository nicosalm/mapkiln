// What each visibility of a world is called wherever it is chosen: the share dialog, and the menu
// on a gallery card of one's own.
import type { Visibility } from './cloud';

export const VISIBILITIES: readonly Visibility[] = ['private', 'link', 'listed'];

export const VISIBILITY_LABELS: Record<Visibility, string> = {
	private: 'Private',
	link: 'Link',
	listed: 'Gallery',
};
