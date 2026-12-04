import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => ({ worldId: params.id });
