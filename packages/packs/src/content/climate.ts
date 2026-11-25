// How warm the land is (PLAN D66). A map is a window onto a planet: its middle lies at a
// latitude, its height spans so many degrees of it, and warmth falls from the equator to the
// poles and with height. Styles tone the ground by it, together with how wet the land is, and
// lay snow where it is cold enough. Genre-neutral. Warmth runs from 0 at a pole to 1 at the
// equator, at sea level.

export interface ClimateGenerator {
	/**
	 * The latitude of the map's middle, in degrees: positive north of the equator, negative
	 * south of it, where the cold lies to the south.
	 */
	latitudeDeg: number;
	/**
	 * How many degrees of latitude the map spans from its north edge to its south. The wider,
	 * the longer a line between two climates stays on the map as its latitude changes: maps
	 * that are half one climate and half another are then easy to come by.
	 */
	spanDeg: number;
	/** Warmth lost for every kilometer the ground stands above the sea: what puts snow on peaks. */
	coolingPerKm: number;
	/** Whether cold water freezes over (1) or stays open however cold it is (0). */
	seaIce: number;
	/**
	 * Lines of equal warmth follow no ruled line: warmth varies by up to this much from place
	 * to place, in swells this far across.
	 */
	variation: number;
	variationMm: number;
}

export const climateGenerator: ClimateGenerator = {
	latitudeDeg: 45,
	spanDeg: 30,
	coolingPerKm: 0.1,
	seaIce: 1,
	variation: 0.04,
	variationMm: 30,
};
