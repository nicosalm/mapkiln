# Architecture

## How a map is made

A world is stored as what people did, not as a picture: the strokes they painted, and the things they placed and named. The map is worked out from that every time.

1. **The document** (`packages/doc`) holds the world. It is a [Yjs](https://yjs.dev) document, so several people can change it at once and their changes merge.
2. **The engine** (`packages/engine`) reads the document in a Web Worker and works out the coast, rivers, relief, forests and where each name goes. The same document always gives the same map, on any computer.
3. **The scene** (`packages/scene`) is what the engine produces: a list of things to draw.
4. **A renderer** draws the scene: `packages/render-pixi` on the screen, `packages/export-svg` in an export. Both draw the same list, so an export matches the screen.

## Packages

| Package       | What it holds                                                          |
| ------------- | ---------------------------------------------------------------------- |
| `doc`         | the document's schema, the commands that change it, and its migrations |
| `engine`      | everything that works a map out from a document                        |
| `packs`       | map styles and content, such as kinds of settlement, as data           |
| `pieces`      | the armies, ships and other figures that stand on a map                |
| `scene`       | the list of things to draw                                             |
| `render-pixi` | drawing a scene on the screen                                          |
| `export-svg`  | drawing a scene as SVG                                                 |
| `text`        | the map's typefaces, and setting text in them                          |
| `sync`        | the messages between a browser and a world's room                      |
| `shared`      | noise, math and constants                                              |

## Where it runs

| Part                             | Where                                | What it does                                                           |
| -------------------------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| `apps/web`                       | a Cloudflare Worker                  | the site, the editor, the admin area and Stripe's webhook              |
| `apps/realtime`                  | a Cloudflare Worker, Durable Objects | one room for each world: it stores the world and passes on each change |
| `supabase`                       | Supabase                             | accounts, who is in which world, plans and the gallery                 |
| Previews, photos, saved versions | Cloudflare R2                        |                                                                        |

A world drawn without an account stays in the browser.

## Rules that hold it together

- **Changes go through commands.** The interface changes a document only through the commands in `packages/doc`, never directly.
- **Nothing depends on chance or the clock.** The engine uses no random numbers and no time of day. Where it needs variety, it uses noise seeded by position.
- **Packages keep to themselves.** The packages that work a map out know nothing of the browser, the screen or any vendor. Lint enforces it.
- **The database decides who sees what.** Access rules are written in Postgres, so a mistake in the app cannot show someone else's world.

## The service role key

Supabase's secret key passes every access rule. Only three places may use it, and none of them reaches the browser:

- the admin area's server code
- Stripe's webhook
- a world's room, for its size and its saved versions

Every admin action is written to `admin_audit_log` before it runs.
