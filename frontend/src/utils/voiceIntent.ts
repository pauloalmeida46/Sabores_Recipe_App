/**
 * Rule-based "intent parser" for the voice-search simulation (US-016, AC2).
 *
 * HONESTY NOTE: the AC asks for interpreting complex intents "por meio de
 * modelo de linguagem leve local" (a light local language model). This
 * project has no bundled ML model and no on-device NLP infrastructure —
 * Expo Go doesn't support shipping/running one, and building that pipeline
 * is well outside this task's scope (see RecipesScreen.tsx's voice-search
 * modal, which is explicit in its UI copy that no real microphone
 * transcription happens in this build either). What stands in for "local
 * lightweight model" here is this function: a small, REAL, deterministic
 * keyword-matching parser — not a trained model, not mocked data, just plain
 * code that actually runs and actually extracts structured filters from
 * text. Same spirit as duplicate.service.ts/suggestions.service.ts on the
 * backend, which document their own simplified-but-real heuristics instead
 * of pretending to be something heavier than they are.
 *
 * Keeps the match list intentionally small (a handful of common phrasings),
 * not an exhaustive grammar — good enough to demonstrate "complex" multi-slot
 * extraction (duration + diet + ingredient-include + ingredient-exclude all
 * in one sentence) without over-engineering a real NLU stack.
 */
import type { SearchRecipesParams } from '../api/recipes';

export interface VoiceIntentResult {
  /** The filters extracted and ready to pass straight to `searchRecipes`. */
  params: SearchRecipesParams;
  /** Human-readable summary of what was understood, for UI feedback. */
  matchedKeywords: string[];
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const QUICK_PATTERNS = [/\brapid[ao]s?\b/, /\bem\s+15\s*min/, /\baté\s+15\s*min/, /\b15\s*minutos?\b/];
const DIET_PATTERNS: Array<{ diet: string; patterns: RegExp[] }> = [
  { diet: 'Vegetariano', patterns: [/\bvegetarian[ao]s?\b/] },
  { diet: 'Vegano', patterns: [/\bvegan[ao]s?\b/] },
  { diet: 'Sem glúten', patterns: [/\bsem\s+gluten\b/] },
  { diet: 'Baixo carboidrato', patterns: [/\bbaixo\s+carboidrato\b/, /\blow\s*carb\b/] },
];
/** "com <ingrediente>" — captures one or two words after "com". */
const WITH_INGREDIENT_PATTERN = /\bcom\s+([a-z0-9çãõáéíóúâêô ]{2,30}?)(?:\s+(?:e|,)\b|$|\.|!|\?)/;
/** "sem <ingrediente>" — only fires when it's NOT one of the known diet phrasings above. */
const WITHOUT_INGREDIENT_PATTERN = /\bsem\s+([a-z0-9çãõáéíóúâêô ]{2,30}?)(?:\s+(?:e|,)\b|$|\.|!|\?)/;

/**
 * Extracts structured search filters from a "spoken" sentence. Returns
 * `matchedKeywords` so the UI can show the user what was understood (and so
 * AC3's "fall back to a plain text search" rule has a clean signal: zero
 * matched keywords means the whole string is sent as `q` instead).
 */
export function parseVoiceIntent(rawText: string): VoiceIntentResult {
  const text = normalize(rawText);
  const matchedKeywords: string[] = [];
  const params: SearchRecipesParams = {};

  if (QUICK_PATTERNS.some((p) => p.test(text))) {
    params.maxDurationMin = 15;
    matchedKeywords.push('rápido (até 15 min)');
  }

  for (const { diet, patterns } of DIET_PATTERNS) {
    if (patterns.some((p) => p.test(text))) {
      params.diet = diet;
      matchedKeywords.push(diet.toLowerCase());
      break; // the backend's `diet` param only accepts one value (see RecipesScreen.tsx's comment on dietParam)
    }
  }

  const withoutMatch = text.match(WITHOUT_INGREDIENT_PATTERN);
  // "sem glúten" is a diet phrase, already handled above — don't also treat
  // "glúten" as an excluded ingredient in that case.
  if (withoutMatch && normalize(withoutMatch[1]).trim() !== 'gluten') {
    params.excludeIngredient = withoutMatch[1].trim();
    matchedKeywords.push(`sem ${withoutMatch[1].trim()}`);
  }

  const withMatch = text.match(WITH_INGREDIENT_PATTERN);
  if (withMatch) {
    params.q = withMatch[1].trim();
    matchedKeywords.push(`com ${withMatch[1].trim()}`);
  }

  // AC3: nothing recognizable — treat the whole sentence as a plain search
  // term rather than returning an empty, useless query. This can never
  // technically "fail" to produce a search, which is why the UI-level
  // "não entendi" message (RecipesScreen.tsx) only fires for a literally
  // empty submission, not for an unrecognized one.
  if (matchedKeywords.length === 0 && text.length > 0) {
    params.q = rawText.trim();
  }

  return { params, matchedKeywords };
}
