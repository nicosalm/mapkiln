# Releasing

## From a change to production

1. **Push to `dev`.** GitHub checks the types and runs the unit and database tests, then deploys to [preview](https://mapkiln-web-preview.nicosalm.workers.dev).
2. **Look at it on preview.**
3. **Open a pull request from `dev` into `main`.** GitHub runs the browser tests.
4. **Get it reviewed.** `main` needs a review from @nicosalm. GitHub lets no one approve their own pull request, so @nicosalm merges those without one.
5. **Merge it.** GitHub deploys `main` to [mapkiln.com](https://mapkiln.com).

A deploy builds the app, updates the database, deploys the realtime Worker, then the app, and waits until the new version is served. If a step fails, the ones after it do not run.

## Undo a release

Put the last version back, from `apps/web` or `apps/realtime`:

```sh
pnpm exec wrangler rollback --name mapkiln-web
pnpm exec wrangler rollback --name mapkiln-realtime
```

The database is not rolled back. Since migrations only ever add, the last version still works with it. Fix the problem on `dev` and release again.

## Environments

Preview and production share nothing but the services that count visits and collect error reports.

|                 | Preview                    | Production         |
| --------------- | -------------------------- | ------------------ |
| App             | `mapkiln-web-preview`      | `mapkiln-web`      |
| Realtime Worker | `mapkiln-realtime-preview` | `mapkiln-realtime` |
| Files           | `mapkiln-blobs-preview`    | `mapkiln-blobs`    |
| Sign-in address | Supabase's own             | `auth.mapkiln.com` |
| Stripe          | the sandbox                | the live account   |

## Settings

What is not secret is in each Worker's `wrangler.jsonc`. Secrets are set once and kept by every deploy.

| Where                   | Secret                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                     | `SUPABASE_SECRET_KEY`, `SEND_EMAIL_HOOK_SECRET`, `ADMIN_USER_IDS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `MODERATION_EMAIL`, `TURNSTILE_SECRET_KEY` |
| Realtime Worker         | `SUPABASE_SECRET_KEY`, `ROOM_REFRESH_SECRET`                                                                                                                |
| Supabase's Vault        | `realtime_url`, `room_refresh_secret` (the same as `ROOM_REFRESH_SECRET`)                                                                                   |
| Each GitHub environment | `CLOUDFLARE_API_TOKEN`, `SUPABASE_ACCESS_TOKEN`                                                                                                             |

Set one of a Worker's with `pnpm exec wrangler secret put <NAME> --name <worker>`.
