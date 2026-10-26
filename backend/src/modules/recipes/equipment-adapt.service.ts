/**
 * US-037 (RF66) — adapting a recipe's steps for an alternative piece of
 * cooking equipment. Uses the standardized approximate conversion table in
 * `modules/conversions/equipment-conversion.ts` (see its doc comment for the
 * exact rules/sources). Never mutates the stored recipe — this is a
 * read-only "preview" computation, same spirit as scaling.service.ts.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { getEquipmentConversionRule } from '../conversions/equipment-conversion';

const MIN_STEP_TIMER_SEC = 30;
/** Matches an explicit temperature mention like "200°C" or "200 graus" (simple, not locale-exhaustive — good enough per the AC's "nice-to-have"). */
const TEMPERATURE_REGEX = /(\d{2,3})\s*(?:°\s*c|graus)/i;

export interface AdaptedStep {
  stepId: string;
  timerSec?: number;
  note?: string;
}

export type AdaptEquipmentResult =
  | { ok: true; fromEquipment: string; targetEquipment: string; adaptedSteps: AdaptedStep[] }
  | { ok: false; message: string };

export const equipmentAdaptService = {
  adapt(recipeId: string, targetEquipment: string): AdaptEquipmentResult {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    // The recipe's "from" equipment is its first declared equipmentNeeded entry.
    const fromEquipment = recipe.equipmentNeeded[0];
    if (!fromEquipment) {
      return { ok: false, message: 'Esta receita não especifica equipamento de preparo.' };
    }

    const rule = getEquipmentConversionRule(fromEquipment, targetEquipment);
    if (!rule) {
      // AC3 — an expected, informative outcome (not every pair makes sense,
      // e.g. Forno <-> Microondas is deliberately absent from the table), so
      // the controller returns this with a 200, not an error status.
      return {
        ok: false,
        message: `Conversão não disponível entre '${fromEquipment}' e '${targetEquipment}' para esta receita.`,
      };
    }

    const adaptedSteps: AdaptedStep[] = [];
    for (const step of recipe.steps) {
      const tempMatch = step.text.match(TEMPERATURE_REGEX);
      const hasTimer = step.timerSec != null;
      if (!hasTimer && !tempMatch) continue; // nothing to adapt on this step

      const adapted: AdaptedStep = { stepId: step.id };
      if (hasTimer) {
        adapted.timerSec = Math.max(MIN_STEP_TIMER_SEC, Math.round((step.timerSec as number) * rule.timeMultiplier));
      }
      if (tempMatch && rule.tempDeltaC) {
        const originalTemp = Number(tempMatch[1]);
        const adjustedTemp = Math.round(originalTemp + rule.tempDeltaC);
        adapted.note = `Temperatura sugerida ao usar ${targetEquipment}: ~${adjustedTemp}°C (original: ${originalTemp}°C).`;
      }
      adaptedSteps.push(adapted);
    }

    return { ok: true, fromEquipment, targetEquipment, adaptedSteps };
  },
};
