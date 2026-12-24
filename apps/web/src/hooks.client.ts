// Errors met while going from page to page, and those nothing on a page catches, are told to the
// error server where the deployment names one (PLAN D153).
import type { HandleClientError } from '@sveltejs/kit/hooks';
import { startTellingFailures, tellFailure } from '#lib/errors/failures-told.js';
import { ERROR_REPORTS_DSN } from '$app/env/public';
import { page } from '$app/state';

if (ERROR_REPORTS_DSN) startTellingFailures(ERROR_REPORTS_DSN, () => page.route.id);

export const handleError: HandleClientError = ({ error, kind }) => {
	console.error(error);
	// A page refused or not found is an answer; anything else was thrown by mistake.
	if (kind === 'unknown') tellFailure(error, 'showing a page');
};
