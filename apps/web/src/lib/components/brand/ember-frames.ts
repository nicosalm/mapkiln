// The mascot, a pixel ember drawn from the kiln's flame, frame by frame: each row a string,
// one character a pixel, its color in `EMBER_FILLS`, a dot where nothing is drawn. Its outline
// and shading follow its body, hottest low and inside, as a flame is.

export interface EmberFrames {
	/** The flame swaying, a frame at a time, in a loop. */
	sway: readonly (readonly string[])[];
	/** Its eyes shut, now and then. */
	blink: readonly string[];
}

export const EMBER: EmberFrames = {
	sway: [
		[
			'..........O.....',
			'.........OO.....',
			'........ORO.....',
			'.......ORRO.....',
			'......ORRO......',
			'.....ORrRO......',
			'.....ORrrRO.....',
			'.O..ORrrrRO.....',
			'.OO.ORrrrrRO....',
			'.ORORrrrrrRO....',
			'.ORRrrrrrrrRO...',
			'ORrrrrrrrrrrRO..',
			'ORrrHKrrrHKrRO..',
			'ORrrKKrArKKrrRO.',
			'ORrrAAAAAAArrRO.',
			'ORrAAAAAAAAArRO.',
			'.ORAAAWWWAAARO..',
			'.ORAAWWWWWAARO..',
			'..OAAAWWWAAAO...',
			'...OOAAAAAOO....',
			'.....OOOOO......',
		],
		[
			'...........O....',
			'..........OO....',
			'.........ORO....',
			'........ORRO....',
			'.......ORRO.....',
			'.....OORRO......',
			'.....ORrrRO.....',
			'.O..ORrrrRO.....',
			'.OO.ORrrrrRO....',
			'.ORORrrrrrRO....',
			'.ORRrrrrrrrRO...',
			'ORrrrrrrrrrrRO..',
			'ORrrHKrrrHKrRO..',
			'ORrrKKrArKKrrRO.',
			'ORrrAAAAAAArrRO.',
			'ORrAAAAAAAAArRO.',
			'.ORAAAWWWAAARO..',
			'.ORAAWWWWWAARO..',
			'..OAAAWWWAAAO...',
			'...OOAAAAAOO....',
			'.....OOOOO......',
		],
		[
			'................',
			'.........OO.....',
			'........ORO.....',
			'.......ORRO.....',
			'......ORRO......',
			'.....ORrRO......',
			'.....ORrrRO.....',
			'.O..ORrrrRO.....',
			'.OO.ORrrrrRO....',
			'.ORORrrrrrRO....',
			'.ORRrrrrrrrRO...',
			'ORrrrrrrrrrrRO..',
			'ORrrHKrrrHKrRO..',
			'ORrrKKrArKKrrRO.',
			'ORrrAAAAAAArrRO.',
			'ORrAAAAAAAAArRO.',
			'.ORAAAWWWAAARO..',
			'.ORAAWWWWWAARO..',
			'..OAAAWWWAAAO...',
			'...OOAAAAAOO....',
			'.....OOOOO......',
		],
		[
			'.........O......',
			'........OO......',
			'.......ORO......',
			'......ORRO......',
			'.....ORRO.......',
			'.....ORrRO......',
			'.....ORrrRO.....',
			'.O..ORrrrRO.....',
			'.OO.ORrrrrRO....',
			'.ORORrrrrrRO....',
			'.ORRrrrrrrrRO...',
			'ORrrrrrrrrrrRO..',
			'ORrrHKrrrHKrRO..',
			'ORrrKKrArKKrrRO.',
			'ORrrAAAAAAArrRO.',
			'ORrAAAAAAAAArRO.',
			'.ORAAAWWWAAARO..',
			'.ORAAWWWWWAARO..',
			'..OAAAWWWAAAO...',
			'...OOAAAAAOO....',
			'.....OOOOO......',
		],
	],
	blink: [
		'..........O.....',
		'.........OO.....',
		'........ORO.....',
		'.......ORRO.....',
		'......ORRO......',
		'.....ORrRO......',
		'.....ORrrRO.....',
		'.O..ORrrrRO.....',
		'.OO.ORrrrrRO....',
		'.ORORrrrrrRO....',
		'.ORRrrrrrrrRO...',
		'ORrrrrrrrrrrRO..',
		'ORrrrrrrrrrrRO..',
		'ORrrKKrArKKrrRO.',
		'ORrrAAAAAAArrRO.',
		'ORrAAAAAAAAArRO.',
		'.ORAAAWWWAAARO..',
		'.ORAAWWWWWAARO..',
		'..OAAAWWWAAAO...',
		'...OOAAAAAOO....',
		'.....OOOOO......',
	],
};

/** What each character of a frame is drawn in. */
export const EMBER_FILLS: Readonly<Record<string, string>> = {
	O: 'var(--mascot-outline)',
	R: 'var(--mascot-flame)',
	r: 'var(--mascot-flame-light)',
	A: 'var(--mascot-heart)',
	W: 'var(--mascot-core)',
	K: 'var(--mascot-eye)',
	H: 'var(--mascot-glint)',
};

/** A run of one color along a row: one rect to draw it. */
export interface PixelRun {
	x: number;
	y: number;
	width: number;
	fill: string;
}

const EMPTY = '.';

/** A frame as runs of one color, a rect each, so a frame is drawn in few shapes. */
export function pixelRuns(rows: readonly string[]): PixelRun[] {
	const runs: PixelRun[] = [];
	rows.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const pixel = row[x] ?? EMPTY;
			let width = 1;
			while (row[x + width] === pixel) width++;
			const fill = EMBER_FILLS[pixel];
			if (fill) runs.push({ x, y, width, fill });
			x += width;
		}
	});
	return runs;
}
