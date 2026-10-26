/**
 * US-037 (RF66) — standardized equipment-conversion rules used by
 * `equipment-adapt.service.ts` (modules/recipes) to adjust a recipe's step
 * timers — and, when a step mentions an explicit temperature, suggest an
 * adjusted one — for an alternative piece of cooking equipment.
 *
 * These are commonly-cited APPROXIMATE kitchen-conversion rules of thumb
 * (e.g. "an air fryer commonly cooks ~20% faster at ~20°C lower than a
 * conventional oven/stovetop", "pressure cooking cuts long-simmer times by
 * roughly 60-70%"), not a precision thermodynamic model — good enough for a
 * quick home-cook suggestion, not a certified substitute for watching the
 * food.
 *
 * Deliberately NOT a dense cross-product: a pair is only listed when the
 * swap makes physical sense for how heat is actually delivered to the food.
 * For example Forno (oven) <-> Microondas (microwave) is intentionally
 * absent — a baked/roasted texture (browning, crust formation via dry
 * radiant/convection heat) isn't something a microwave reproduces by just
 * scaling a time/temperature multiplier, so AC3 ("inform the user when the
 * conversion isn't available") is meant to apply there rather than this
 * table inventing a number that would mislead the cook.
 */

export interface EquipmentConversionRule {
  /** Multiplier applied to every step's `timerSec` (e.g. 0.8 = ~20% less time). */
  timeMultiplier: number;
  /** Degrees (°C) added to an explicit temperature mentioned in a step's text, when applicable. */
  tempDeltaC?: number;
}

/**
 * Canonical equipment labels used as keys here MUST match the exact strings
 * seeded on recipes' `equipmentNeeded` in `db/seed-data.ts` (verified there:
 * 'Fogão', 'Forno', 'Liquidificador', 'Air fryer', 'Panela de pressão',
 * 'Batedeira' — the profile's separate equipment list additionally has
 * 'Processador'/'Fogão lento', which aren't used as a recipe's "from"
 * equipment in the seed data, so they're not given conversion rules here).
 */
const CONVERSION_TABLE: Record<string, Record<string, EquipmentConversionRule>> = {
  Fogão: {
    // Air fryers commonly cook ~20% faster than stovetop frying/sautéing, at a lower effective temperature.
    'Air fryer': { timeMultiplier: 0.8, tempDeltaC: -20 },
    // Pressure cooking is dramatically faster for long-simmered stovetop dishes — ~65% less time (0.35 ≈ 1 - 0.65).
    'Panela de pressão': { timeMultiplier: 0.35 },
  },
  Forno: {
    // Same "air fryer runs hotter/faster for its stated temp" rule of thumb as Fogão -> Air fryer.
    'Air fryer': { timeMultiplier: 0.8, tempDeltaC: -20 },
  },
  'Air fryer': {
    // Reverse of Fogão -> Air fryer (1 / 0.8 = 1.25).
    Fogão: { timeMultiplier: 1.25, tempDeltaC: 20 },
    // Reverse of Forno -> Air fryer.
    Forno: { timeMultiplier: 1.25, tempDeltaC: 20 },
  },
  'Panela de pressão': {
    // Reverse of Fogão -> Panela de pressão (1 / 0.35 ≈ 2.85) — going back to
    // stovetop simmering takes roughly 2.85x as long as the pressure-cooked time.
    Fogão: { timeMultiplier: 2.85 },
  },
};

/** Returns the conversion rule for `from -> to`, or `undefined` when that pair isn't in the table (AC3). */
export function getEquipmentConversionRule(from: string, to: string): EquipmentConversionRule | undefined {
  return CONVERSION_TABLE[from]?.[to];
}
