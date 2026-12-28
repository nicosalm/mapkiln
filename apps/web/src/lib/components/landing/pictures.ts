// The landing page's pictures and recordings in each color scheme: what the page draws, and what
// is read ahead as a link to it is followed (PLAN D124). Each picture is kept at two widths; the
// page says how wide it is drawn where it stands. All are of World of Aldria but the hero's.
import type { ColorScheme } from '@map/scene';
import { type Picture, twoWidths } from '../../read-ahead';
import { EDITOR_FITS_QUERY } from '../site/site';
import { type Recording, stillOf } from './recording';

const FOLDER = '../../assets/landing/';
const FILES = import.meta.glob<string>('../../assets/landing/*.{webp,mp4}', {
	eager: true,
	query: '?url',
	import: 'default',
});

function fileOf(name: string): string {
	const url = FILES[`${FOLDER}${name}`];
	if (url === undefined) throw new Error('A slide names a file the landing page does not have');
	return url;
}

/** Every slide's picture fills one frame, so all are of one size. */
export const SLIDE = { widthPx: 1920, heightPx: 1200, halfPx: 1120 };
/** What a slide's recording is drawn at. */
export const SLIDE_RECORDING = { widthPx: 1600, heightPx: 1000 };

/** The latitudes one country is shown at, from the equator north. */
export const CLIMATE_LATITUDES = [5, 30, 75] as const;
/** The map styles one country is shown in. */
export const SHOWN_STYLES = ['atlas', 'ink', 'parchment', 'canvas'] as const;

export type SlidePicture =
	| 'realms'
	| 'details'
	| `climate-${(typeof CLIMATE_LATITUDES)[number]}`
	| `styles-${(typeof SHOWN_STYLES)[number]}`;

export function slidePicture(name: SlidePicture, scheme: ColorScheme, sizes: string): Picture {
	const at = (widthPx: number) => fileOf(`${name}-${scheme}-${widthPx}.webp`);
	return twoWidths([at(SLIDE.halfPx), at(SLIDE.widthPx)], SLIDE, sizes);
}

export type SlideRecording = 'editor' | 'rivers' | 'sharing';

export function recordingOf(name: SlideRecording, scheme: ColorScheme): Recording {
	return {
		src: fileOf(`${name}-${scheme}.mp4`),
		poster: fileOf(`${name}-${scheme}-poster.webp`),
		firstFrame: fileOf(`${name}-${scheme}-first.webp`),
	};
}

/** The still the landing page's editor stands on until it draws its own map (PLAN D136). */
export const editorStill = (scheme: ColorScheme): string => fileOf(`hero-${scheme}.webp`);

/**
 * What the page's first screen shows: the editor's still where a screen holds the editor, else
 * the recording on its still.
 */
export function firstScreenPictures(
	scheme: ColorScheme,
	playsAtOnce: boolean,
	editorFits: boolean,
): Picture[] {
	const first = editorFits
		? editorStill(scheme)
		: stillOf(recordingOf('editor', scheme), playsAtOnce);
	return [{ src: first }];
}

const MOTION = '(prefers-reduced-motion: no-preference)';
/** The screens and settings that choose the first screen's picture, as a media query names each. */
const SCREENS = [
	{ editorFits: true, playsAtOnce: true, media: EDITOR_FITS_QUERY },
	{ editorFits: false, playsAtOnce: true, media: `(not ${EDITOR_FITS_QUERY}) and ${MOTION}` },
	{
		editorFits: false,
		playsAtOnce: false,
		media: `(not ${EDITOR_FITS_QUERY}) and (not ${MOTION})`,
	},
];

/**
 * The first screen's pictures with the screen each is for, for the server, which cannot know it,
 * to have the browser ask for along with the page. A theme chosen on the site over the system's is
 * known to the page alone, which then reads its own picture as well.
 */
export const FIRST_SCREEN_BY_MEDIA = (['light', 'dark'] as const).flatMap((scheme) =>
	SCREENS.flatMap(({ editorFits, playsAtOnce, media }) =>
		firstScreenPictures(scheme, playsAtOnce, editorFits).map(({ src }) => ({
			src,
			media: `(prefers-color-scheme: ${scheme}) and ${media}`,
		})),
	),
);
