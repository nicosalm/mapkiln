// The only way the app raises toasts, so variants and timing stay consistent.
import { type ExternalToast, toast } from 'svelte-sonner';

export const TOAST_DURATION_MS = {
	success: 3000,
	info: 4000,
	warning: 6000,
	error: 8000,
} as const;

type Options = Pick<ExternalToast, 'description' | 'action' | 'id'>;

export const notify = {
	success: (message: string, options?: Options) =>
		toast.success(message, { duration: TOAST_DURATION_MS.success, ...options }),
	info: (message: string, options?: Options) =>
		toast.info(message, { duration: TOAST_DURATION_MS.info, ...options }),
	warning: (message: string, options?: Options) =>
		toast.warning(message, { duration: TOAST_DURATION_MS.warning, ...options }),
	error: (message: string, options?: Options) =>
		toast.error(message, { duration: TOAST_DURATION_MS.error, ...options }),
	dismiss: (id?: string | number) => toast.dismiss(id),
};
