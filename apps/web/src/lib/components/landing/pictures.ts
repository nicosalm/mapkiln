// The landing page's pictures and recordings in each color scheme: what the page draws, and what
// is read ahead as a link to it is followed (PLAN D124). Each picture is kept at two widths; the
// page says how wide it is drawn where it stands.
import type { ColorScheme } from '@map/scene';
import canvasMapDarkHalf from '../../assets/landing/canvas-map-dark-1296.webp';
import canvasMapDark from '../../assets/landing/canvas-map-dark-2592.webp';
import canvasMapLightHalf from '../../assets/landing/canvas-map-light-1296.webp';
import canvasMapLight from '../../assets/landing/canvas-map-light-2592.webp';
import climateDark8Half from '../../assets/landing/climate-dark-8-1190.webp';
import climateDark8 from '../../assets/landing/climate-dark-8-2380.webp';
import climateDark45Half from '../../assets/landing/climate-dark-45-1190.webp';
import climateDark45 from '../../assets/landing/climate-dark-45-2380.webp';
import climateDark65Half from '../../assets/landing/climate-dark-65-1190.webp';
import climateDark65 from '../../assets/landing/climate-dark-65-2380.webp';
import climateLight8Half from '../../assets/landing/climate-light-8-1190.webp';
import climateLight8 from '../../assets/landing/climate-light-8-2380.webp';
import climateLight45Half from '../../assets/landing/climate-light-45-1190.webp';
import climateLight45 from '../../assets/landing/climate-light-45-2380.webp';
import climateLight65Half from '../../assets/landing/climate-light-65-1190.webp';
import climateLight65 from '../../assets/landing/climate-light-65-2380.webp';
import detailsDarkHalf from '../../assets/landing/details-dark-1280.webp';
import detailsDark from '../../assets/landing/details-dark-2560.webp';
import detailsLightHalf from '../../assets/landing/details-light-1280.webp';
import detailsLight from '../../assets/landing/details-light-2560.webp';
import editorDark from '../../assets/landing/editor-dark.mp4';
import editorDarkFirst from '../../assets/landing/editor-dark-first.webp';
import editorDarkPoster from '../../assets/landing/editor-dark-poster.webp';
import editorLight from '../../assets/landing/editor-light.mp4';
import editorLightFirst from '../../assets/landing/editor-light-first.webp';
import editorLightPoster from '../../assets/landing/editor-light-poster.webp';
import heroDark from '../../assets/landing/hero-dark.webp';
import heroLight from '../../assets/landing/hero-light.webp';
import mapDarkHalf from '../../assets/landing/hero-map-dark-1296.webp';
import mapDark from '../../assets/landing/hero-map-dark-2592.webp';
import mapLightHalf from '../../assets/landing/hero-map-light-1296.webp';
import mapLight from '../../assets/landing/hero-map-light-2592.webp';
import inkMapDarkHalf from '../../assets/landing/ink-map-dark-1296.webp';
import inkMapDark from '../../assets/landing/ink-map-dark-2592.webp';
import inkMapLightHalf from '../../assets/landing/ink-map-light-1296.webp';
import inkMapLight from '../../assets/landing/ink-map-light-2592.webp';
import parchmentMapDarkHalf from '../../assets/landing/parchment-map-dark-1296.webp';
import parchmentMapDark from '../../assets/landing/parchment-map-dark-2592.webp';
import parchmentMapLightHalf from '../../assets/landing/parchment-map-light-1296.webp';
import parchmentMapLight from '../../assets/landing/parchment-map-light-2592.webp';
import riverDark from '../../assets/landing/river-dark.mp4';
import riverDarkFirst from '../../assets/landing/river-dark-first.webp';
import riverDarkPoster from '../../assets/landing/river-dark-poster.webp';
import riverLight from '../../assets/landing/river-light.mp4';
import riverLightFirst from '../../assets/landing/river-light-first.webp';
import riverLightPoster from '../../assets/landing/river-light-poster.webp';
import sharingDark from '../../assets/landing/sharing-dark.mp4';
import sharingDarkFirst from '../../assets/landing/sharing-dark-first.webp';
import sharingDarkPoster from '../../assets/landing/sharing-dark-poster.webp';
import sharingLight from '../../assets/landing/sharing-light.mp4';
import sharingLightFirst from '../../assets/landing/sharing-light-first.webp';
import sharingLightPoster from '../../assets/landing/sharing-light-poster.webp';
import { type Picture, twoWidths } from '../../read-ahead';
import { EDITOR_FITS_QUERY } from '../site/site';
import { type Recording, stillOf } from './recording';

/** A picture's files at half and at full width, in each color scheme. */
type Widths = Record<ColorScheme, readonly [string, string]>;

/** The editor at work: an island painted and given rivers, relief, a range, a lake and a forest. */
export const EDITOR_RECORDING: Record<ColorScheme, Recording> = {
	light: { src: editorLight, poster: editorLightPoster, firstFrame: editorLightFirst },
	dark: { src: editorDark, poster: editorDarkPoster, firstFrame: editorDarkFirst },
};

/** A range painted across a river, which finds a new course through it. */
export const RIVER_RECORDING: Record<ColorScheme, Recording> = {
	light: { src: riverLight, poster: riverLightPoster, firstFrame: riverLightFirst },
	dark: { src: riverDark, poster: riverDarkPoster, firstFrame: riverDarkFirst },
};

/** Three people in one world: two paint land, a forest and a range while the third looks on. */
export const SHARING_RECORDING: Record<ColorScheme, Recording> = {
	light: { src: sharingLight, poster: sharingLightPoster, firstFrame: sharingLightFirst },
	dark: { src: sharingDark, poster: sharingDarkPoster, firstFrame: sharingDarkFirst },
};

/** Elturon and its neighbors, in each style. */
export const ARCHIPELAGO = { widthPx: 2592, heightPx: 1510, halfPx: 1296 };
const ARCHIPELAGO_STYLES = {
	ink: { light: [inkMapLightHalf, inkMapLight], dark: [inkMapDarkHalf, inkMapDark] },
	atlas: { light: [mapLightHalf, mapLight], dark: [mapDarkHalf, mapDark] },
	parchment: {
		light: [parchmentMapLightHalf, parchmentMapLight],
		dark: [parchmentMapDarkHalf, parchmentMapDark],
	},
	canvas: {
		light: [canvasMapLightHalf, canvasMapLight],
		dark: [canvasMapDarkHalf, canvasMapDark],
	},
} as const satisfies Record<string, Widths>;
export type ArchipelagoStyle = keyof typeof ARCHIPELAGO_STYLES;

export const archipelagoPicture = (
	style: ArchipelagoStyle,
	scheme: ColorScheme,
	sizes: string,
): Picture => twoWidths(ARCHIPELAGO_STYLES[style][scheme], ARCHIPELAGO, sizes);

/** Terrasburg's Details open in the editor beside the Outline, over Caledor, read in View. */
export const DETAILS = { widthPx: 2560, heightPx: 1600, halfPx: 1280 };
const DETAILS_WIDTHS: Widths = {
	light: [detailsLightHalf, detailsLight],
	dark: [detailsDarkHalf, detailsDark],
};

export const detailsPicture = (scheme: ColorScheme, sizes: string): Picture =>
	twoWidths(DETAILS_WIDTHS[scheme], DETAILS, sizes);

/** The climate render's widths: one stretch of a world at the three latitudes it is shown at. */
export const CLIMATE = { widthPx: 2380, heightPx: 1330, halfPx: 1190 };
const CLIMATE_LATITUDES = {
	8: { light: [climateLight8Half, climateLight8], dark: [climateDark8Half, climateDark8] },
	45: { light: [climateLight45Half, climateLight45], dark: [climateDark45Half, climateDark45] },
	65: { light: [climateLight65Half, climateLight65], dark: [climateDark65Half, climateDark65] },
} as const satisfies Record<number, Widths>;
export type ClimateLatitude = keyof typeof CLIMATE_LATITUDES;

export const climatePicture = (
	degrees: ClimateLatitude,
	scheme: ColorScheme,
	sizes: string,
): Picture => twoWidths(CLIMATE_LATITUDES[degrees][scheme], CLIMATE, sizes);

/** The still the landing page's editor stands on until it draws its own map (PLAN D136). */
export const EDITOR_STILL: Record<ColorScheme, string> = { light: heroLight, dark: heroDark };

/**
 * What the page's first screen shows: the editor's still where a screen holds the editor, else
 * the recording on its still.
 */
export function firstScreenPictures(
	scheme: ColorScheme,
	playsAtOnce: boolean,
	editorFits: boolean,
): Picture[] {
	const first = editorFits ? EDITOR_STILL[scheme] : stillOf(EDITOR_RECORDING[scheme], playsAtOnce);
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
