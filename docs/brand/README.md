# MapKiln brand mark

The wordmark is "mapkiln" set in Bricolage Grotesque at weight 800, with the final n drawn as a kiln: a five-brick arch on two piers with a flame in the opening. The kiln alone is the icon.

## Files

- `logotype.svg`: ink letters, ember flame. For light grounds.
- `logotype-reversed.svg`: paper letters, ember flame. For dark grounds.
- `logotype-on-ember.svg`: ink letters, paper flame. For the ember ground.
- `logotype-ink.svg`, `logotype-white.svg`: one colour.
- `logotype-current.svg`: letters in `currentColor`, ember flame. For inline use in the app, where the letters take the text colour.
- `logotype-small.svg`, `logotype-small-reversed.svg`: the kiln without brick joints. For widths under 150 px. `logotype-small.png` and `logotype-small-reversed.png` (4,000 px wide, no background) are for places that take no SVG, such as Stripe.
- `icon.svg`, `icon-reversed.svg`, `icon-ink.svg`, `icon-white.svg`: the kiln alone.
- `icon-small.svg`, `icon-small-reversed.svg`: the kiln without brick joints. For heights under 28 px.
- `tile-paper.svg`, `tile-ink.svg`, `tile-ember.svg`: the kiln on a rounded square, for app icons.
- `favicon.svg`: the small kiln on a square. The kiln is ink in a light colour scheme and paper in a dark one. The app serves its own copy, `apps/web/src/lib/assets/favicon.svg`.
- `construction.svg`: the kiln drawn over the typeface's own l and n, with its guides.
- `88x31.png`, `88x31.gif`: a web badge at exactly 88 by 31 pixels, the mascot on the shore of a lake beside "mapkiln" in a bold pixel face whose last n is the kiln, before a snow-topped range, pines and the moon, in a border two pixels wide, a dark line around a silver one. The fire lights the sky, the slopes that face it and the water. In the GIF the mascot sways and blinks as the footer's does, embers rise and cool, the stars twinkle, one falls, the water shifts and the kiln's flame leans; the site serves it at `/88x31.gif`.
- `discord-icon.png`, `discord-icon.gif`: the Discord server icon, 512 by 512, the mascot alone on paper (`discord-icon-ink` on ink), each of its pixels drawn 20 times larger, inside the circle Discord crops it to. In the GIF it sways and blinks as the footer's does. An animated icon needs a boosted server.
- `link-preview.jpg` (1,200 by 630): the picture a pasted link to the site shows, the wordmark centered over Caledor from the World of Aldria in Canvas, light, blurred by 4 px under white at 35%. The app serves its own copy, `apps/web/src/lib/assets/site/preview.jpg`.
- `linkedin-project.jpg` (1,200 by 630): the picture for a project on a LinkedIn profile, the same map unblurred over an ink band with `logotype-reversed.svg` at its left. LinkedIn draws a button over the middle, so the wordmark stands clear of it.
- `banner-3x1.jpg` (3,000 by 1,000, for X and Bluesky headers) and `banner-4x1.jpg` (3,168 by 792, for a LinkedIn banner or a letterhead): the same map, unblurred, beside an ink panel with the wordmark. The panel is at the right, since a profile picture covers the lower left.
- `profile-ink.png`, `profile-paper.png` (800 by 800): the kiln on a full square of ink or paper, for a profile picture. The kiln is 55% of the width, so a circle crop leaves clear space around it.
- `pixel/`: the scripts that draw the badge, the server icon and the badges on a profile (`python3 docs/brand/pixel/badge.py`, `discord.py`, `profile_badges.py`; ImageMagick encodes them) and the site's ink scenes (`node docs/brand/pixel/scenes.mjs`, which writes their rows into the app). The mascot in the first two is the sprite in `ember-frames.ts`, read from it, so each is the footer's mascot pixel for pixel.

The app draws the wordmark and the kiln inline, from `apps/web/src/lib/components/brand/`, so the letters take the text colour and the kiln can answer the pointer. The kiln is drawn once, in `kiln.svelte`, which the wordmark sets as its last letter, with its joints only where a mark is large enough for them (`bricks`); the header, the footer and the editor use the small marks. While a mark is pointed at, its flame bends with the pointer's movement and ducks under a press; nothing moves at rest or under reduced motion (PLAN D106).

## Colours

- Ink `#1B2538`: letters and brick.
- Ember `#E8541E`: the flame only.
- Paper `#FEFDFD`: ground. The white of the interface (`--neutral-0`).
- Amber `#FFC95E`: the mascot's heart. Never in the mark.
- Accent `#CA3C02`: buttons and links, the interface's `--ember-600`. White on it is 5.1 to 1.

Contrast: ink on paper 15.1 to 1, ember on paper 3.6 to 1, ember on ink 4.2 to 1. Ember passes the 3 to 1 needed for graphics and not the 4.5 to 1 needed for text, so it is never used for words.

In Stripe's branding settings, the brand color is ink, the accent color is the accent above, the logo is `logotype-small-reversed.png` where the page behind it is ink and `logotype-small.png` where it is white, and the icon is `profile-ink.png`. Supporter's own picture is `supporter-ink.png` (480 by 480), the mascot on ink, cropped from `discord-icon-ink.png` so that each of its pixels falls on two of the screen's at the 48 Stripe draws it.

## Use

- Keep clear space of half the x-height on every side.
- Under 28 px tall for the icon, or 150 px wide for the wordmark, use the small files: brick joints blur at those sizes.
- In one colour the flame stays readable because it stands clear of the brick. Do not join it to the piers.

## How the kiln n is drawn

Every measure comes from Bricolage Grotesque at weight 800, width 100, optical size 96, so the kiln sits among the letters as one of them.

- Each pier is as wide as the typeface's stem, 0.311 of the x-height.
- The opening between the piers is 1.7 stems wide.
- The arch is half a ring, one stem thick. Its top reaches the top of the typeface's n, 1.03 x-heights with the overshoot, and it springs from its own centre line so its ends stand flush over the piers.
- The arch has five bricks. The joints between them, and between arch and pier, are 0.058 of the x-height wide.
- The flame is six cubic curves cut flat at the baseline. It is at most 0.68 of the opening's width and 0.9 of its height.
- The small files leave out the joints and draw the flame 12% larger.

## Mascot

A pixel ember, the kiln's own flame come alive: its lopsided tip and side lick, two eyes with a glint, an amber heart low in its body. It is 16 by 21 pixels, drawn at two screen pixels to one so its edges stay crisp, in deep ember (outline), ember, light ember, amber and a pale core, with ink eyes and a white glint. It stands on the site footer's top line over the wordmark's kiln; its flame sways through four frames and it blinks now and then, and it stands still under reduced motion. Its frames are `apps/web/src/lib/components/brand/ember-frames.ts`, its colors the `--mascot-*` tokens. It is drawn as our own fire spirit, after none in particular.

## Typeface

Bricolage Grotesque by Mathieu Triay, under the SIL Open Font License 1.1. The letters in these files are outlines, so no font file ships with them.
