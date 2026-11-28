import fs from 'node:fs';
import path from 'node:path';
import { renderCard } from '../../utils/renderCard';
import { Recipe } from './recipes.types';

/**
 * Universal recipe cover art (fills the "sem foto, vazio" gap for any recipe
 * nobody has personally photographed).
 *
 * HONESTY NOTE (same spirit as stepIllustration.ts/assistant.service.ts):
 * there is no legitimate way to source real licensed stock photography here,
 * so this renders a deterministic ILLUSTRATED card (solid color + the
 * cuisine name), not a real photo — same idea as stepIllustration.ts's
 * per-category step art, one level up (a recipe's own cover instead of a
 * guided-cooking step). Bucketed by CUISINE/COURSE/CATEGORY, not by
 * individual recipe, since many recipes share the same cuisine — this keeps
 * the number of generated images small and cacheable regardless of how many
 * recipes exist.
 */
const COVER_CACHE_DIR = path.join(__dirname, '..', '..', '..', 'data', 'covers');

const WIDTH = 720;
const HEIGHT = 480;

type CoverBucket =
  | 'italiana'
  | 'brasileira'
  | 'contemporanea'
  | 'doce'
  | 'bebida'
  | 'entrada'
  | 'acompanhamento'
  | 'geral';

const BUCKET_LOOKS: Record<CoverBucket, { color: string; label: string }> = {
  italiana: { color: '#C0392B', label: 'Cozinha Italiana' },
  brasileira: { color: '#1E8449', label: 'Cozinha Brasileira' },
  contemporanea: { color: '#6B5B95', label: 'Cozinha Contemporânea' },
  doce: { color: '#D4795A', label: 'Confeitaria' },
  bebida: { color: '#2E86C1', label: 'Bebida' },
  entrada: { color: '#B9770E', label: 'Entrada' },
  acompanhamento: { color: '#839192', label: 'Acompanhamento' },
  geral: { color: '#5D6D7E', label: 'Sabores' },
};

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const CUISINE_KEYWORD_BUCKETS: Array<{ bucket: CoverBucket; keywords: string[] }> = [
  { bucket: 'italiana', keywords: ['italia', 'italiana'] },
  { bucket: 'brasileira', keywords: ['brasil', 'brasileira'] },
  { bucket: 'contemporanea', keywords: ['contemporanea', 'moderna', 'fusao'] },
  { bucket: 'doce', keywords: ['confeitaria', 'sobremesa', 'sobremesas', 'doce', 'doces'] },
];

/** Pure, synchronous — safe to call on every recipe response (see safety.service.ts#toClient). */
export function coverBucketFor(recipe: Pick<Recipe, 'cuisine' | 'course' | 'category'>): CoverBucket {
  if (recipe.category === 'bebida') return 'bebida';

  const normalizedCuisine = normalize(recipe.cuisine ?? '');
  for (const { bucket, keywords } of CUISINE_KEYWORD_BUCKETS) {
    if (keywords.some((k) => normalizedCuisine.includes(k))) return bucket;
  }

  if (recipe.course === 'sobremesa') return 'doce';
  if (recipe.course === 'entrada') return 'entrada';
  if (recipe.course === 'acompanhamento') return 'acompanhamento';

  return 'geral';
}

export const COVER_BUCKET_KEYS = Object.keys(BUCKET_LOOKS) as CoverBucket[];

export const coverService = {
  /** Generates (or returns the cached) cover .png for this bucket key. */
  async getOrGenerate(bucketKey: string): Promise<string> {
    const look = BUCKET_LOOKS[bucketKey as CoverBucket];
    if (!look) {
      throw new Error(`Bucket de capa desconhecido: "${bucketKey}".`);
    }

    if (!fs.existsSync(COVER_CACHE_DIR)) {
      fs.mkdirSync(COVER_CACHE_DIR, { recursive: true });
    }
    const outputFile = path.join(COVER_CACHE_DIR, `${bucketKey}.png`);
    if (fs.existsSync(outputFile)) {
      return outputFile;
    }

    const buffer = await renderCard({
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: look.color,
      lines: [look.label],
      fontSize: 40,
    });
    fs.writeFileSync(outputFile, buffer);
    return outputFile;
  },
};
