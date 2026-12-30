# Development

## Set up

You need [Node](https://nodejs.org) (the version in `.node-version`), [pnpm](https://pnpm.io), [Docker](https://www.docker.com) and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```sh
pnpm install
supabase start
cp apps/web/.dev.vars.example apps/web/.dev.vars
cp apps/realtime/.dev.vars.example apps/realtime/.dev.vars
pnpm dev
```

The app opens at <http://localhost:5173>. That is enough to draw, sign in with a code and share a world.

Sign-in codes are not sent by email locally. Read them at <http://127.0.0.1:54324>.

Some things need more:

| To use                      | Add                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Saved versions, sizes       | `SUPABASE_SECRET_KEY` in `apps/realtime/.dev.vars`, from `supabase status`                                    |
| The admin area              | the same key in `apps/web/.dev.vars`, and your account's id as `ADMIN_USER_IDS`; the account needs two-factor |
| Sign-in with Google, GitHub | an OAuth app's id and secret in `supabase/.env`, named as in `supabase/config.toml`                           |
| Supporter's checkout        | Stripe's test keys in `apps/web/.dev.vars`                                                                    |

`apps/web/.dev.vars.example` lists every setting and what it does.

## Everyday commands

| Command                      | What it does                                                     |
| ---------------------------- | ---------------------------------------------------------------- |
| `pnpm dev`                   | runs the app on port 5173 and the realtime Worker on 8787        |
| `pnpm check`                 | checks types                                                     |
| `pnpm test`                  | runs the unit and component tests, skipping what has not changed |
| `pnpm test:db`               | tests the database's access rules, with Supabase running         |
| `pnpm --filter web test:e2e` | drives the built app in a browser                                |
| `pnpm format`                | formats and lints                                                |

A commit formats the files in it, and a push runs `check` and `test` first.

The browser tests that sign in are skipped unless you ask for them: `ACCOUNTS=1 pnpm --filter web test:e2e`. They need Supabase running, and ports 4173 and 8787 free.

## Tests

- A bug fix starts with a test that fails because of the bug.
- Tests share one database and never clear it. Each makes data of its own, with ids of its own, and checks only that data.

## Change the database

1. Make a migration with `supabase migration new <name>`, and write it in SQL.
2. Apply it with `supabase migration up`, then run `pnpm gen:types`.
3. Add a test under `supabase/tests` for every access rule it adds or changes.

A migration only ever adds. The code already running has to work with the new schema, because the database is updated before the app. Take something away in a later change, once no code reads it.
