/**
 * Meteorological season from a latitude + date (US-017).
 *
 * Deliberate scope simplification, called out explicitly per the task spec:
 * this only uses the SIGN of the latitude (southern vs. northern hemisphere)
 * to pick which set of months maps to which season name — it does not do any
 * reverse geocoding or look up the user's actual city/country. A real
 * location-aware feature would want that for edge cases, but "south vs.
 * north" is enough to demonstrate the location-gated flow this story asks
 * for (RF/AC: use location only with explicit consent, degrade gracefully
 * when denied) without pulling in a geocoding dependency/service.
 *
 * One edge case IS handled explicitly rather than ignored: within the
 * tropics (|latitude| <= 23.5°, the Tropic of Cancer/Capricorn band), the
 * four-season model doesn't meaningfully apply — returning `null` here
 * means "no dominant season for this location", which the caller
 * (RecipesScreen) treats as "don't filter by season" rather than forcing a
 * wrong label onto a region that doesn't have one.
 *
 * Meteorological (not astronomical) seasons are used, i.e. calendar-month
 * aligned: Dec-Feb / Mar-May / Jun-Aug / Sep-Nov, shifted by 6 months between
 * hemispheres.
 */
export type Season = 'verão' | 'outono' | 'inverno' | 'primavera';

const SOUTHERN_HEMISPHERE_SEASONS_BY_MONTH: Season[] = [
  'verão', // Jan
  'verão', // Feb
  'outono', // Mar
  'outono', // Apr
  'outono', // May
  'inverno', // Jun
  'inverno', // Jul
  'inverno', // Aug
  'primavera', // Sep
  'primavera', // Oct
  'primavera', // Nov
  'verão', // Dec
];

const NORTHERN_HEMISPHERE_SEASONS_BY_MONTH: Season[] = [
  'inverno', // Jan
  'inverno', // Feb
  'primavera', // Mar
  'primavera', // Apr
  'primavera', // May
  'verão', // Jun
  'verão', // Jul
  'verão', // Aug
  'outono', // Sep
  'outono', // Oct
  'outono', // Nov
  'inverno', // Dec
];

/** Latitude (in degrees) of the Tropic of Cancer/Capricorn — the accepted boundary of the tropics. */
const TROPICAL_LATITUDE_BOUND = 23.5;

/**
 * `latitude < 0` → southern hemisphere (e.g. Brazil); `>= 0` → northern.
 * Returns `null` within the tropical band (see module doc comment above).
 */
export function seasonForLocation(latitude: number, date: Date = new Date()): Season | null {
  if (Math.abs(latitude) <= TROPICAL_LATITUDE_BOUND) {
    return null;
  }
  const monthIndex = date.getMonth(); // 0-11
  const table = latitude < 0 ? SOUTHERN_HEMISPHERE_SEASONS_BY_MONTH : NORTHERN_HEMISPHERE_SEASONS_BY_MONTH;
  return table[monthIndex];
}
