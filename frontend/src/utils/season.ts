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
 * A stricter tropical-latitude cutoff ("no dominant season near the
 * equator") was tried and reverted: this app's primary audience is Brazil,
 * where most of the population lives within that band, and people there
 * still talk about "verão"/"inverno" day to day — a feature that just gives
 * up for most of the country isn't useful. Always assigning a season from
 * the hemisphere sign (reverted to the original, simpler behavior) is the
 * right tradeoff for this app's actual users.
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

/** `latitude < 0` → southern hemisphere (e.g. Brazil); `>= 0` → northern. */
export function seasonForLocation(latitude: number, date: Date = new Date()): Season {
  const monthIndex = date.getMonth(); // 0-11
  const table = latitude < 0 ? SOUTHERN_HEMISPHERE_SEASONS_BY_MONTH : NORTHERN_HEMISPHERE_SEASONS_BY_MONTH;
  return table[monthIndex];
}
