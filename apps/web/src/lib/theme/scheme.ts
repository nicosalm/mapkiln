import type { ColorScheme } from '@map/scene';
import { mode } from 'mode-watcher';

/** The color scheme the page is shown in, which picks the pictures it shows; light until known. */
export const shownScheme = (): ColorScheme => mode.current ?? 'light';
