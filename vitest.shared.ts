// Settings every package's Vitest config shares.

/**
 * CI runs every package's checks at once on a small runner, several times slower than a
 * laptop: property tests that take a second here have timed out at Vitest's default there.
 */
export const TEST_TIMEOUT_MS = 60_000;
