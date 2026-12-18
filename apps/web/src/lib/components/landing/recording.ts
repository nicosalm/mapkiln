// A recording of the editor as a page plays it on a loop (`loop-video.svelte`): its file, the
// finished map, and its first frame.
import { prefersReducedMotion } from 'svelte/motion';

export interface Recording {
	src: string;
	/** The finished map. */
	poster: string;
	firstFrame: string;
}

/** Whether a recording plays by itself: where motion is welcome. */
export const playsByItself = (): boolean => !prefersReducedMotion.current;

/**
 * The still a recording stands on until it plays: its first frame where it plays by itself, so
 * starting shows no jump, and the finished map where it waits to be played.
 */
export const stillOf = (recording: Recording, playsAtOnce: boolean): string =>
	playsAtOnce ? recording.firstFrame : recording.poster;
