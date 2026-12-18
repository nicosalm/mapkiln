// About's map, read ahead with the page (PLAN D124).
import { readAhead } from '#lib/read-ahead.js';
import { shownScheme } from '#lib/theme/scheme.js';
import type { PageLoad } from './$types';
import { aboutMap } from './pictures';

export const load: PageLoad = () => readAhead([aboutMap(shownScheme())]);
