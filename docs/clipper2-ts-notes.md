# Notes on clipper2-ts

What MapKiln learned about `clipper2-ts` (2.0.1-19, a port of Clipper2) while making a fold clip only what a stroke comes near (`packages/engine/src/near-clip.ts`, 2026-11-26). Kept here for a possible report or pull request upstream, later. None of it is a fault in the results MapKiln gets: the engine's tests hold the fold's output to what clipping everything gives.

Line numbers are those of `src/Engine.ts` in 2.0.1-19.

## What a result depends on, beyond the paths near a clip

These matter to anyone who clips part of a subject and expects what clipping all of it gives.

1. **Where two edges cross depends on the heights of unrelated vertices.** `addNewIntersectNode` (line 1872) keeps a crossing inside the band between two neighboring vertex heights (the scanbeam): one worked out to lie outside the band is moved onto the nearer edge, or to the band's edge. Any vertex of any path, however far away, sets a band's edge. With only the near rings sent and nothing to stand for those heights, 257 of 939 clips on the heavy fixture came out a few coordinate units different. Upstream Clipper2 does the same, by design. MapKiln reproduces the bands with a comb of vertices at the heights the clip spans.
2. **The output is not a fixed point.** Run again over a ring it made, a union now and then takes the tip off a spike thinner than a coordinate unit: two or three times in the 8,000 to 19,000 clips of a soak run (450 random worlds, 8,671 strokes).
3. **A path that crossed itself comes out starting at an arbitrary vertex.** `fixSelfIntersects` and `doSplitOp` (lines 3052, 3077) leave the output record pointing at whichever vertex the split ended on. The next pass starts the same ring after its topmost vertex, so a ring's rotation differs between the pass that cleaned it up and every pass after. MapKiln does not vouch for such a ring and clips everything when one comes back (75 of 1,158 clips on the heavy fixture).
4. **Rings come out lowest first, each starting after its topmost vertex.** Not a fault, and not documented: output order follows the sweep.

## Small things

- **Negative zero in the output.** A coordinate may come out as `-0` or `0` depending on which of two equal scanline values is taken first. Nothing downstream of MapKiln tells them apart; `x + 0` on output would settle it.
- **`preserveCollinear` defaults to `true`** (line 572).
- **The local minima are sorted by height alone** (line 776: `b.vertex.pt.y - a.vertex.pt.y`), so ties keep the order the paths were given in, since the sort is stable. To verify before reporting: whether upstream sorts ties by x as well, and whether any result depends on it.

## A cost worth knowing

A union of a subject of 11,000 vertices with a clip of 50 takes about 4 ms (0.38 µs a vertex) wherever the clip lies: every vertex of the subject is read, and passed through. A filter by bounding box inside the library could not skip them without changing the order paths come out in. This is what `near-clip.ts` works around from the outside: 1,000 strokes fold in 1.3 s where they took 6.8 s.
