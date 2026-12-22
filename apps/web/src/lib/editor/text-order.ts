// One collator for every list of names: `localeCompare` given options makes a new one at each call.
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Orders words as a reader does, case and accents aside. */
export const byText = collator.compare;
