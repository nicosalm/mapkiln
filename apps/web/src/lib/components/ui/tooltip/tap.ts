// Tooltips on a touch screen. A finger never hovers, and the library opens no tooltip for one, so
// what only a tooltip says could not be read there. A tap opens the tooltip of a control that does
// nothing when pressed: one that cannot be pressed now, or one that is there to explain something.
import { getContext, setContext } from 'svelte';

/** What a trigger asks of its tooltip. */
export interface TapOpener {
	isOpen: () => boolean;
	open: () => void;
}

const KEY = Symbol('tooltip-tap');

export const setTapOpener = (opener: TapOpener): TapOpener => setContext(KEY, opener);
export const getTapOpener = () => getContext<TapOpener | undefined>(KEY);
