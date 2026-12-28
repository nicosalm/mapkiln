// What each visibility of a world is called wherever it is chosen or shown: the share dialog, the
// menu on a gallery card of one's own, and one's cards on Your worlds.
import type { Visibility } from './cloud';

export const VISIBILITIES: readonly Visibility[] = ['private', 'link', 'listed'];

export const VISIBILITY_LABELS: Record<Visibility, string> = {
	private: 'Private',
	link: 'Public link',
	listed: 'Gallery',
};
