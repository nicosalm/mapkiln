# MapKiln

MapKiln is a map editor for invented worlds and campaigns, at [mapkiln.com](https://mapkiln.com). You paint the rough shape of the land, its water and its mountains, and MapKiln works out the coast, the rivers and the relief. Then you add realms, towns, roads and names, alone or with other people in the same world.

![A map made in MapKiln](docs/brand/link-preview.jpg)

## Run it

You need [Node](https://nodejs.org) (the version in `.node-version`), [pnpm](https://pnpm.io), [Docker](https://www.docker.com) and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```sh
pnpm install
supabase start
cp apps/web/.dev.vars.example apps/web/.dev.vars
cp apps/realtime/.dev.vars.example apps/realtime/.dev.vars
pnpm dev
```

The app opens at <http://localhost:5173>. [Development](docs/development.md) covers the rest of the setup, the tests and changes to the database.

## Read more

- [Development](docs/development.md): set up, test and change the database.
- [Architecture](docs/architecture.md): how a map is made, what each package does and where it all runs.
- [Releasing](docs/releasing.md): how a change reaches preview and then production, and how to undo one.
- [Brand](docs/brand/README.md): the logo, the colors and the mascot.
- [Security](SECURITY.md): how to report a vulnerability.
- [Third-party notices](THIRD_PARTY_NOTICES.md): the typefaces MapKiln adapts, and their licenses.
