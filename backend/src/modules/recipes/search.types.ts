export interface SearchParams {
  q?: string;
  maxDurationMin?: number;
  difficulty?: string;
  diet?: string;
  allergens?: string[];
  season?: string;
  equipment?: string[];
  /** Technique id (see modules/techniques) — US-015. */
  technique?: string;
  /** US-068 — 'bebida' shows only drink recipes; omitted shows everything (comida + bebida). */
  category?: string;
  highlightIngredient?: string;
  excludeIngredient?: string;
  sort?: 'relevance' | 'recent' | 'popular';
  /** Only recipes created by the requesting account. */
  mine?: boolean;
}
