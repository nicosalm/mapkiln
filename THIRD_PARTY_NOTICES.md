# Third-party notices

Code copied or adapted from other projects is listed here with its license. Dependencies installed through npm are covered by their own packages.

## Fonts

The label faces are built by `packages/text/fonts/build.py`: each cut to static styles, trimmed to Latin, Greek and Cyrillic with kerning as its only layout feature, given what it lacks of those from Source Sans 3, and renamed, as the SIL Open Font License, Version 1.1 asks of a Modified Version. The fonts' own copyright, trademark and license notices are kept in them, and a face that takes characters from Source Sans 3 carries Adobe's notice too.

- **Kiln Sans** (`packages/text/fonts/KilnSans-*.ttf`) is Source Sans 3 by Paul D. Hunt for Adobe, © 2010–2020 Adobe (http://www.adobe.com/), with Reserved Font Name "Source": the license is `packages/text/fonts/OFL-SourceSans3.txt`. The site's pages use the same files compressed to WOFF2 (`apps/web/src/lib/assets/fonts/KilnSans-*.woff2`, license beside them as `OFL-KilnSans.txt`).
- **Kiln Serif** (`packages/text/fonts/KilnSerif-*.ttf`) is Source Serif 4 by Frank Grießhammer for Adobe, © 2014–2023 Adobe (http://www.adobe.com/), with Reserved Font Name "Source", at its default optical size: the license is `packages/text/fonts/OFL-SourceSerif4.txt`.
- **Kiln Hand** (`packages/text/fonts/KilnHand-Regular.ttf`) is Neucha by Jovanny Lemonad, © 2005–2010 Jovanny Lemonad, with the characters Neucha lacks from Source Sans 3: the licenses are `packages/text/fonts/OFL-Neucha.txt` and `packages/text/fonts/OFL-SourceSans3.txt`.
- **Kiln Geometric** (`packages/text/fonts/KilnGeometric-*.ttf`), which the app calls 1979, is Jost by Owen Earl, © 2020 The Jost Project Authors (https://github.com/indestructible-type), with the Greek that Jost lacks from Source Sans 3: the licenses are `packages/text/fonts/OFL-Jost.txt` and `packages/text/fonts/OFL-SourceSans3.txt`.
- **Bricolage Grotesque**, the typeface the brand's wordmark is drawn from, is by Mathieu Triay, © 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage), under the SIL Open Font License 1.1. The wordmark and icons are outlines (docs/brand), so no font file ships.
- **The passkey icon** (`apps/web/src/lib/assets/brands/passkey-*.svg`), on the sign-in page's passkey button, is the FIDO Alliance's, used under its Passkey Icon Usage Agreement. The passkey icon is a trademark of FIDO Alliance, Inc.
- **The Google "G"** (`apps/web/src/lib/assets/brands/google.svg`) is Google's, used as its sign-in branding guidelines set out; the **GitHub mark** (`components/brands/github-mark.svelte`) is GitHub's and the **Discord mark** (`components/brands/discord-mark.svelte`) is Discord's, their outlines from Simple Icons (CC0).
