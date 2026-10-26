/**
 * US-067 (RF117) — "consultar despensa e receitas por assistente virtual".
 *
 * ============================================================================
 * READ THIS BEFORE ASSUMING MORE EXISTS THAN DOES: this is NOT a real Alexa
 * Skill or Google Action. Publishing either requires an Amazon/Google
 * developer account, an account-linking OAuth flow negotiated with that
 * platform, and a publicly-reachable HTTPS endpoint certified by them — none
 * of which is achievable inside this coding session (no external developer
 * accounts, no public hosting, no certification process). Nothing in this
 * module should be read as implying a published Alexa Skill or Google Action
 * exists; none does.
 *
 * What IS implemented, honestly and fully functionally: the backend webhook
 * logic a REAL Alexa/Google integration would eventually call once
 * published. Given an intent, it returns the exact same data the app's own
 * screens already show (pantry summary, pantry-based recipe suggestion),
 * phrased as a short sentence suitable for a voice assistant to read aloud.
 * Authentication reuses the EXACT SAME bearer-token `requireAuth` middleware
 * as every other protected route in this app (see assistant.routes.ts) — a
 * real Alexa/Google deployment would instead use whichever account-linking
 * scheme that platform requires (its own OAuth flow against this backend),
 * which is out of scope to build here. A missing/invalid token gets the same
 * 401 every other protected route gives, never leaking whether a given token
 * belongs to a real account.
 * ============================================================================
 */
import { pantryService } from '../pantry/pantry.service';
import { suggestionsService } from '../recipes/suggestions.service';
import { AppError } from '../../utils/AppError';
import { AssistantIntent, AssistantQueryResult } from './assistant.types';

function describePantryStatus(ownerId: string): string {
  const summary = pantryService.getSummary(ownerId);
  if (summary.total === 0) {
    return 'Sua despensa está vazia no momento.';
  }
  const itemsWord = summary.total === 1 ? 'item' : 'itens';
  if (summary.expiringSoon === 0) {
    return `Você tem ${summary.total} ${itemsWord} na despensa, nenhum vencendo em breve.`;
  }
  const expiringWord = summary.expiringSoon === 1 ? 'item vencendo' : 'itens vencendo';
  return `Você tem ${summary.total} ${itemsWord} na despensa, ${summary.expiringSoon} ${expiringWord} em breve.`;
}

function describeRecipeSuggestion(ownerId: string): string {
  // Same pantry-based suggestion rules as the rest of the app (US-002) —
  // reused as-is, exactly per the AC's wording ("seguindo as mesmas regras
  // da sugestão por despensa"), never a separate/looser heuristic.
  const result = suggestionsService.list(ownerId);
  if (result.empty || result.suggestions.length === 0) {
    return result.message ?? 'Nenhuma sugestão de receita disponível com o que há na sua despensa agora.';
  }
  const top = result.suggestions[0];
  if (top.missingIngredients.length === 0) {
    return `Sugestão: ${top.recipe.title}. Você já tem todos os ingredientes na despensa.`;
  }
  const ingredientWord = top.missingIngredients.length === 1 ? 'ingrediente' : 'ingredientes';
  return `Sugestão: ${top.recipe.title}. Faltam ${top.missingIngredients.length} ${ingredientWord}: ${top.missingIngredients.join(', ')}.`;
}

export const assistantService = {
  query(ownerId: string, intent: AssistantIntent): AssistantQueryResult {
    if (intent === 'pantry_status') {
      return { intent, response: describePantryStatus(ownerId) };
    }
    if (intent === 'recipe_suggestion') {
      return { intent, response: describeRecipeSuggestion(ownerId) };
    }
    throw AppError.badRequest('intent inválido — use "pantry_status" ou "recipe_suggestion".');
  },
};
