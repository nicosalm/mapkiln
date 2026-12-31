// What turns the wheel over the map: told by itself (`wheel.ts`), or as the person chose where that
// was wrong (PLAN D165).

const STORAGE_KEY = 'mapkiln:input-device';
export const INPUT_DEVICES = ['automatic', 'mouse', 'trackpad'] as const;
export type InputDevice = (typeof INPUT_DEVICES)[number];

export const INPUT_DEVICE_LABELS: Record<InputDevice, string> = {
	automatic: 'Automatic',
	mouse: 'Mouse',
	trackpad: 'Trackpad',
};

export const isInputDevice = (value: unknown): value is InputDevice =>
	INPUT_DEVICES.some((device) => device === value);

/** The one last chosen in this browser. Storage may be unavailable, which leaves it to be told. */
export function readInputDevice(): InputDevice {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		return isInputDevice(stored) ? stored : 'automatic';
	} catch {
		return 'automatic';
	}
}

export function saveInputDevice(device: InputDevice): void {
	try {
		localStorage.setItem(STORAGE_KEY, device);
	} catch {
		// A preference that can't be stored only lasts for this page.
	}
}
