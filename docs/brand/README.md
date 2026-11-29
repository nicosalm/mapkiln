# MapKiln brand mark

The wordmark is "mapkiln" set in Bricolage Grotesque at weight 800, with the final n drawn as a kiln: a five-brick arch on two piers with a flame in the opening. The kiln alone is the icon.

## Files

- `logotype.svg`: ink letters, ember flame. For light grounds.
- `logotype-reversed.svg`: paper letters, ember flame. For dark grounds.
- `logotype-on-ember.svg`: ink letters, paper flame. For the ember ground.
- `logotype-ink.svg`, `logotype-white.svg`: one colour.
- `logotype-current.svg`: letters in `currentColor`, ember flame. For inline use in the app, where the letters take the text colour.
- `logotype-small.svg`, `logotype-small-reversed.svg`: the kiln without brick joints. For widths under 150 px.
- `icon.svg`, `icon-reversed.svg`, `icon-ink.svg`, `icon-white.svg`: the kiln alone.
- `icon-small.svg`, `icon-small-reversed.svg`: the kiln without brick joints. For heights under 28 px.
- `tile-paper.svg`, `tile-ink.svg`, `tile-ember.svg`: the kiln on a rounded square, for app icons.
- `favicon.svg`: the small kiln on a square. The kiln is ink in a light colour scheme and paper in a dark one. The app serves its own copy, `apps/web/src/lib/assets/favicon.svg`.
- `construction.svg`: the kiln drawn over the typeface's own l and n, with its guides.

The app draws the wordmark and the kiln inline, from `apps/web/src/lib/components/brand/`, so the letters take the text colour and the flame can flicker under the pointer.

## Colours

- Ink `#1B2538`: letters and brick.
- Ember `#E8541E`: the flame only.
- Paper `#F6F0E4`: ground.

Contrast: ink on paper 13.5 to 1, ember on paper 3.2 to 1, ember on ink 4.2 to 1. Ember passes the 3 to 1 needed for graphics and not the 4.5 to 1 needed for text, so it is never used for words.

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

## Typeface

Bricolage Grotesque by Mathieu Triay, under the SIL Open Font License 1.1. The letters in these files are outlines, so no font file ships with them.
