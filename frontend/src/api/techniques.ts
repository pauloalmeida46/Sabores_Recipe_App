import { apiGet } from './client';
import type { RecipeDetail } from './recipes';

/**
 * Local mirror of the backend's Technique shape (see
 * app/backend/src/modules/techniques/techniques.types.ts).
 *
 * `videoUrl` is always `null` in this mock build — there's no video asset
 * pipeline in this project. See techniques.repository.ts's header comment on
 * the backend for the full explanation. Screens showing a technique MUST
 * render an explicit "vídeo não disponível" placeholder when it's null,
 * never a broken/blank player.
 */
export interface Technique {
  id: string;
  name: string;
  description: string;
  videoUrl: string | null;
}

export interface TechniqueWithRecipes extends Technique {
  recipeIds: string[];
  recipes: RecipeDetail[];
}

export function getTechniques(): Promise<{ techniques: Technique[] }> {
  return apiGet<{ techniques: Technique[] }>('/techniques');
}

export function getTechnique(id: string): Promise<TechniqueWithRecipes> {
  return apiGet<TechniqueWithRecipes>(`/techniques/${id}`);
}
