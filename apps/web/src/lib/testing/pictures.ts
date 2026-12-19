// Pictures for the tests of what shows one, drawn here so that a test says what its picture holds.

const BAND_PX = 8;

/** A picture of these colors in bands side by side, as an address an image can show. */
export function pictureOf(...colors: string[]): string {
	const canvas = document.createElement('canvas');
	canvas.width = colors.length * BAND_PX;
	canvas.height = BAND_PX;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	colors.forEach((color, band) => {
		context.fillStyle = color;
		context.fillRect(band * BAND_PX, 0, BAND_PX, BAND_PX);
	});
	return canvas.toDataURL('image/png');
}

/** A map as a card shows one: land in its sea. */
export const mapPicture = () => pictureOf('steelblue', 'khaki', 'steelblue');
/** What a world with no land is drawn as: its sea alone. */
export const seaPicture = () => pictureOf('steelblue');
