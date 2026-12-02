import type { CloudWorld } from './cloud';

const VISIBILITY_WORDS: Record<CloudWorld['visibility'], string> = {
	private: 'Private',
	link: 'Anyone with the link',
	listed: 'Listed in the gallery',
};

/** How a cloud world is shared, as its card says it: "Private, only you", "Anyone with the link, 3 people". */
export function sharingLine(world: Pick<CloudWorld, 'visibility' | 'memberCount'>): string {
	const people = world.memberCount <= 1 ? 'only you' : `${world.memberCount} people`;
	return `${VISIBILITY_WORDS[world.visibility]}, ${people}`;
}
