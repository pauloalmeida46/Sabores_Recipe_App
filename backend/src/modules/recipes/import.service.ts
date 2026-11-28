/**
 * ============================================================================
 * Recipe import from a link or a text file (US-009, RF19-21) — REAL
 * extraction/heuristics, not a mock. Both paths here genuinely parse their
 * input and return a RecipeDraftPayload-shaped object for the client to
 * review/edit before saving — nothing is persisted server-side.
 *
 * Also the backend half of US-008's photo-recognition flow: the client runs
 * on-device OCR (ML Kit) on the photo and posts the extracted text to
 * `/import/text` below, exactly like a pasted/loaded text file. There is no
 * separate "recognize" endpoint — the text-import heuristic doesn't care
 * where its input text came from.
 *
 * URL import: fetches the page server-side and looks for schema.org Recipe
 * data embedded as JSON-LD (`<script type="application/ld+json">`), which is
 * what the vast majority of real recipe blogs/sites embed for SEO — so this
 * is a genuinely working extractor for real-world URLs. When no Recipe
 * JSON-LD is found, it throws a clear AppError instead of fabricating
 * ingredients/steps (AC: "informar falha e permitir nova tentativa").
 *
 * Text import: a free-text heuristic parser — section headers
 * ("Ingredientes" / "Modo de preparo", "Preparo", "Instruções", "Passos")
 * delimit the sections; everything above the first header is the title;
 * ingredient lines are run through the same heuristic the manual editor uses
 * (ported to utils/parseIngredientLine.ts since backend code can't import
 * across the frontend/backend boundary — see BACKEND_DATABASE.md).
 *
 * Every non-obvious parsing/interpretation choice is documented inline next
 * to the helper that makes it, following this codebase's convention (see
 * suggestions.service.ts / duplicate.service.ts).
 * ============================================================================
 */
import { AppError } from '../../utils/AppError';
import { normalizeText } from '../../utils/normalize';
import { parseIngredientLine } from '../../utils/parseIngredientLine';
import { RecipeDraftPayload, RecipeIngredient, RecipeStep } from './recipes.types';

const FETCH_TIMEOUT_MS = 8000;
// 2MB is far more than any real recipe page's HTML — this just caps how much
// a hostile/huge response can make the server buffer/parse.
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/* ============================================================================
 * URL import
 * ========================================================================= */

/**
 * Basic SSRF guard appropriate for a school project, NOT a production-grade
 * defense: it only string/regex-matches the hostname actually written in the
 * URL. It does NOT resolve DNS to check the real IP (so a hostname that
 * *resolves* to a private address would slip through — "DNS rebinding"), and
 * `fetch` below follows redirects without re-checking the final hostname. A
 * real deployment would need to resolve-then-check the IP (ideally on every
 * hop) or route the request through an egress proxy with an allow-list.
 */
function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '0.0.0.0' || host === '::1') return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  return false;
}

/** Reads `response.body` up to MAX_RESPONSE_BYTES, cancelling the stream once the cap is hit. */
async function readBodyCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    // No streaming body available (shouldn't happen with Node's fetch) — fall back to reading it whole.
    return response.text();
  }

  const chunks: Buffer[] = [];
  let receivedBytes = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    const remaining = MAX_RESPONSE_BYTES - receivedBytes;
    if (remaining <= 0) {
      await reader.cancel('response too large').catch(() => {});
      break;
    }
    const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
    chunks.push(slice);
    receivedBytes += slice.length;
    if (receivedBytes >= MAX_RESPONSE_BYTES) {
      await reader.cancel('response too large').catch(() => {});
      break;
    }
  }

  return Buffer.concat(chunks).toString('utf-8');
}

async function fetchHtml(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw AppError.badRequest('URL inválida. Verifique o link e tente novamente.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.badRequest('Apenas links http(s) são suportados.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw AppError.badRequest('Esse endereço não pode ser importado.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'SaboresApp/1.0 (+importador de receitas)' },
    });
  } catch {
    // Network error, DNS failure, or the AbortController firing on timeout —
    // fetch doesn't distinguish these in a typed way, so one message covers all.
    throw AppError.badRequest(
      'Não foi possível acessar esse link. Verifique o endereço e tente novamente.'
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw AppError.badRequest(
      `Não foi possível acessar esse link (HTTP ${response.status}). Verifique o endereço e tente novamente.`
    );
  }

  return readBodyCapped(response);
}

/** Matches every `<script type="application/ld+json">...</script>` block (regex, not an HTML parser — see brief). */
const JSON_LD_SCRIPT_REGEX = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/**
 * schema.org Recipe nodes can appear as: a single object, an array of
 * objects (several JSON-LD graphs concatenated), or wrapped in
 * `{ "@graph": [...] }` (common with WordPress/Yoast SEO plugins). `@type`
 * itself can be a single string or an array containing "Recipe" (a node can
 * have multiple types). This walks all of those shapes recursively.
 */
function findRecipeNode(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }
  if (!value || typeof value !== 'object') return null;

  const node = value as Record<string, unknown>;
  const type = node['@type'];
  const types = Array.isArray(type) ? type : [type];
  if (types.includes('Recipe')) return node;

  if (Array.isArray(node['@graph'])) {
    return findRecipeNode(node['@graph']);
  }
  return null;
}

function extractJsonLdRecipeNode(html: string): Record<string, unknown> | null {
  for (const match of html.matchAll(JSON_LD_SCRIPT_REGEX)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      // Malformed/truncated (e.g. our size cap cut the response mid-script) — skip, try the next block.
      continue;
    }
    const node = findRecipeNode(json);
    if (node) return node;
  }
  return null;
}

/** schema.org allows `recipeYield` to be a number, a string (e.g. "4 porções"), or an array of either — grab the first positive number found. */
function parseServings(value: unknown): number | undefined {
  const candidates = Array.isArray(value) ? value : [value];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && candidate > 0) return Math.round(candidate);
    if (typeof candidate === 'string') {
      const match = candidate.match(/\d+/);
      if (match) {
        const n = parseInt(match[0], 10);
        if (n > 0) return n;
      }
    }
  }
  return undefined;
}

/**
 * Minimal ISO-8601 duration parser for schema.org's prepTime/cookTime/
 * totalTime (e.g. "PT25M", "PT1H30M", "P0DT1H30M0S"). Full ISO-8601 durations
 * can carry years/months/weeks/days before the "T", but recipe sites only
 * ever use hours/minutes/seconds in practice — so this only implements the
 * `P(\d+D)?T(\d+H)?(\d+M)?(\d+S)?` subset, which covers real-world pages.
 * Anything that doesn't match (or resolves to 0) returns undefined rather
 * than throwing — a bad duration shouldn't fail the whole import.
 */
function parseIsoDurationToMinutes(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const match = value.trim().match(/^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!match) return undefined;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const totalMinutes = Math.round(hours * 60 + minutes + seconds / 60);
  return totalMinutes > 0 ? totalMinutes : undefined;
}

/** `recipeIngredient` is schema.org `Text[]` — plain strings. Each line goes through the same heuristic the manual editor uses. */
function extractIngredients(value: unknown): RecipeIngredient[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
    .map((line) => {
      const parsed = parseIngredientLine(line);
      return {
        id: crypto.randomUUID(),
        name: parsed.name,
        quantity: parsed.quantity,
        unit: parsed.unit,
        scalingRule: 'linear' as const,
      };
    })
    .filter((ingredient) => ingredient.name.length > 0);
}

/** A free-text instructions blob (no HowToStep markup): split on newlines, stripping bullet/numbering; a single-paragraph blob becomes one step. */
function splitInstructionsText(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .map((line) => stripLeadingMarker(line.trim()))
    .filter((line) => line.length > 0);
}

function stripLeadingMarker(line: string): string {
  return line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
}

/**
 * A single `recipeInstructions` array element: a plain string, a
 * `HowToStep` (`{ text: "..." }`), or a `HowToSection`
 * (`{ "@type": "HowToSection", itemListElement: [...] }`) — flattened one
 * level, since a section's items are themselves almost always HowToSteps.
 */
function extractStepsFromInstructionItem(item: unknown): string[] {
  if (typeof item === 'string') {
    const trimmed = item.trim();
    return trimmed ? [trimmed] : [];
  }
  if (item && typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    if (obj['@type'] === 'HowToSection' && Array.isArray(obj.itemListElement)) {
      return obj.itemListElement.flatMap((el) => extractStepsFromInstructionItem(el));
    }
    if (typeof obj.text === 'string' && obj.text.trim()) return [obj.text.trim()];
    if (typeof obj.name === 'string' && obj.name.trim()) return [obj.name.trim()];
  }
  return [];
}

/** `recipeInstructions`: plain string, string[], or HowToStep[]/HowToSection[] — see brief. */
function extractStepsFromInstructions(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === 'string') return splitInstructionsText(value);
  if (Array.isArray(value)) return value.flatMap((item) => extractStepsFromInstructionItem(item));
  return extractStepsFromInstructionItem(value);
}

function buildSteps(stepTexts: string[]): RecipeStep[] {
  return stepTexts.map((text, idx) => ({
    id: crypto.randomUUID(),
    order: idx + 1,
    text,
    // No reliable way to know which ingredients a scraped step uses — left
    // empty; the editor's own "new step references everything" default
    // kicks in once the user edits/saves the imported draft (see
    // NewRecipeFormScreen's buildPayload()).
    ingredientRefs: [],
  }));
}

function buildDraftFromJsonLd(node: Record<string, unknown>): RecipeDraftPayload {
  const title = typeof node.name === 'string' ? node.name.trim() : undefined;
  // Bonus fields beyond the brief's required mapping — trivial to extract and
  // useful for review, but the user can always fill them in manually if absent.
  const cuisine = typeof node.recipeCuisine === 'string' ? node.recipeCuisine.trim() : undefined;
  const tags =
    typeof node.keywords === 'string'
      ? node.keywords
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

  const servings = parseServings(node.recipeYield);
  const ingredients = extractIngredients(node.recipeIngredient);
  const steps = buildSteps(extractStepsFromInstructions(node.recipeInstructions));

  const prepTimeMin = parseIsoDurationToMinutes(node.prepTime);
  const cookTimeMin = parseIsoDurationToMinutes(node.cookTime);
  // totalTime is often omitted even when prep/cook are present — best-effort
  // fallback to their sum so the form's totalTimeMin >= max(prep, cook)
  // invariant (checked on save, see recipes.validation.ts) isn't needlessly
  // broken by a half-filled import.
  const totalTimeMin =
    parseIsoDurationToMinutes(node.totalTime) ??
    (prepTimeMin !== undefined && cookTimeMin !== undefined ? prepTimeMin + cookTimeMin : undefined);

  return {
    title,
    cuisine,
    tags,
    servings,
    prepTimeMin,
    cookTimeMin,
    totalTimeMin,
    ingredients: ingredients.length > 0 ? ingredients : undefined,
    steps: steps.length > 0 ? steps : undefined,
  };
}

/* ============================================================================
 * Text import
 * ========================================================================= */

type Section = 'ingredients' | 'instructions';

// Matched against the whole line (after normalizeText + stripping surrounding
// punctuation/dashes), so "INGREDIENTES:", "-- Modo de Preparo --" etc. all match.
const INGREDIENTS_HEADERS = new Set(['ingredientes']);
const INSTRUCTIONS_HEADERS = new Set([
  'modo de preparo',
  'modo de fazer',
  'preparo',
  'instrucoes',
  'instrucao',
  'passos',
]);

function matchSectionHeader(lineNormalized: string): Section | null {
  const cleaned = lineNormalized.replace(/^[-–—*\s]+|[-–—*:\s]+$/g, '');
  if (INGREDIENTS_HEADERS.has(cleaned)) return 'ingredients';
  if (INSTRUCTIONS_HEADERS.has(cleaned)) return 'instructions';
  return null;
}

/**
 * Free-text recipe parser (US-009 AC2). Interpretation choices:
 *  - The first non-empty line found before any recognized header is the
 *    title (if a header is the very first line, there's no title).
 *  - Headers are matched case/accent-insensitively via normalizeText, so
 *    "Ingredientes", "INGREDIENTES" and "ingredientes" all match.
 *  - Ingredient lines go through parseIngredientLine; instruction lines get
 *    a leading numbering/bullet marker stripped ("1.", "1)", "-", "•", "*").
 *  - Blank lines are skipped everywhere.
 *  - Throws when the text is too short to be a recipe, or when NEITHER
 *    section header was found at all (a header being present but empty is
 *    not an error — the user still gets back a reviewable, if incomplete,
 *    draft).
 */
function parseFreeTextRecipe(rawText: string): RecipeDraftPayload {
  const text = (rawText ?? '').trim();
  if (text.length < 10) {
    throw AppError.badRequest(
      'Não conseguimos identificar ingredientes/instruções nesse texto. Verifique se o texto tem seções como "Ingredientes" e "Modo de preparo".'
    );
  }

  let title: string | undefined;
  let section: Section | null = null;
  let sawIngredientsHeader = false;
  let sawInstructionsHeader = false;
  const ingredientLines: string[] = [];
  const instructionLines: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const header = matchSectionHeader(normalizeText(line));
    if (header) {
      section = header;
      if (header === 'ingredients') sawIngredientsHeader = true;
      else sawInstructionsHeader = true;
      continue;
    }

    if (!section) {
      if (title === undefined) title = line;
      continue;
    }
    if (section === 'ingredients') ingredientLines.push(line);
    else instructionLines.push(stripLeadingMarker(line));
  }

  if (!sawIngredientsHeader && !sawInstructionsHeader) {
    throw AppError.badRequest(
      'Não conseguimos identificar ingredientes/instruções nesse texto. Verifique se o texto tem seções como "Ingredientes" e "Modo de preparo".'
    );
  }

  const ingredients: RecipeIngredient[] = ingredientLines
    .map((line) => parseIngredientLine(line))
    .filter((parsed) => parsed.name.length > 0)
    .map((parsed) => ({
      id: crypto.randomUUID(),
      name: parsed.name,
      quantity: parsed.quantity,
      unit: parsed.unit,
      scalingRule: 'linear' as const,
    }));

  const steps = buildSteps(instructionLines.filter((line) => line.length > 0));

  return {
    title,
    ingredients: ingredients.length > 0 ? ingredients : undefined,
    steps: steps.length > 0 ? steps : undefined,
  };
}

export const importService = {
  async fromUrl(url: string): Promise<RecipeDraftPayload> {
    const trimmed = (url ?? '').trim();
    if (!trimmed) {
      throw AppError.badRequest('Informe uma URL para importar.');
    }
    const html = await fetchHtml(trimmed);
    const node = extractJsonLdRecipeNode(html);
    if (!node) {
      throw AppError.badRequest(
        'Não encontramos dados estruturados de receita nesse link. Tente copiar o texto da receita e usar a opção de importar por texto.'
      );
    }
    return buildDraftFromJsonLd(node);
  },

  fromText(text: string): RecipeDraftPayload {
    return parseFreeTextRecipe(text);
  },
};
