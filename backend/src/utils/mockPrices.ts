/**
 * Flat mock price-per-category table (NOT a live price feed) — used to turn
 * a count of discarded pantry items into a rough estimated R$ value for the
 * waste-analysis insight (US-005). Intentionally simple: one flat value per
 * category, applied per discard event, with no unit conversion or regional
 * pricing. Exported from a shared util (rather than living inside the pantry
 * module) so a later Sprint 2 story — e.g. a recipe/plan cost-estimate
 * feature — can reuse the same table instead of inventing another one.
 */
export const MOCK_CATEGORY_PRICES: Record<string, number> = {
  'Hortaliças': 6,
  'Proteínas': 18,
  'Grãos & Massas': 8,
  'Temperos & Outros': 10,
  'Laticínios': 12,
  'Frutas': 5,
};

/** Used when a discard event's category isn't in the table above. */
export const DEFAULT_CATEGORY_PRICE = 8;
