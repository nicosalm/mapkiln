// Standard wording for error messages. A message says what failed ("Could not save the photo")
// and then what to do next. It never includes the error's own text, which is meant for developers.
import { SITE } from '@map/shared';

export const TRY_AGAIN = 'Try again.';
/** When the server could not be reached. */
export const CHECK_CONNECTION = 'Check your connection and try again.';
export const RELOAD_TO_UPDATE = `Reload the page to update ${SITE.name}.`;
export const NEWER_WORLD = `This world was saved by a newer version of ${SITE.name}. Reload the page to update.`;

/** A one-line error message for showing next to a control: "Could not save the photo. Try again." */
export const couldNot = (what: string, then: string = TRY_AGAIN) => `Could not ${what}. ${then}`;
