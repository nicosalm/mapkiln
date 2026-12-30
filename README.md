# mapkiln

[![ci](https://github.com/nicosalm/mapkiln/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/nicosalm/mapkiln/actions/workflows/ci.yml)
[![deploy](https://github.com/nicosalm/mapkiln/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/nicosalm/mapkiln/actions/workflows/deploy.yml)

mapkiln is a map editor for invented worlds and campaigns, at
https://mapkiln.com. You paint the rough shape of the land, its water
and its mountains, and it works out the coast, the rivers and the
relief. Then you add realms, towns, roads and names, alone or with other
people in the same world.

A world is stored as what people did to it, in a Yjs document. The
engine in `packages/engine` works the map out from that in a Web Worker,
and PixiJS draws it. The app in `apps/web` is SvelteKit on a Cloudflare
Worker, each shared world has a room of its own in `apps/realtime`, and
accounts are kept in Supabase. See `docs/architecture.md`.

To run it locally, you need Node, pnpm, Docker and the Supabase CLI.
Copy `.dev.vars.example` to `.dev.vars` in both `apps/web` and
`apps/realtime`. Then `pnpm install`, `supabase start` and `pnpm dev`
will serve the app at http://localhost:5173. `pnpm check` checks the
types, `pnpm test` runs the tests, and `pnpm format` runs Biome. See
`docs/development.md`.

Every push to `dev` is tested and deployed to preview. A pull request
into `main` needs a review, and merging it deploys to mapkiln.com. See
`docs/releasing.md`.

To report a vulnerability, see `SECURITY.md`. The typefaces are adapted
from other people's work, credited in `THIRD_PARTY_NOTICES.md`.
