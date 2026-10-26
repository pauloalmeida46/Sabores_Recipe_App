/**
 * Fixed catalog of cooking techniques (US-069, RF-style "biblioteca de
 * técnicas"). Same shape as modules/allergens/allergens.ts: a small reference
 * list + lookup helpers, not a store-backed collection (there's no admin flow
 * to create/edit techniques, so it never touches db/store.ts).
 *
 * ============================================================================
 * `videoUrl` — HONEST LIMITATION, read before wiring up any UI for this field.
 * The AC for US-069 asks for a short video per technique ("vídeo curto").
 * This project has no video assets, no video-hosting/streaming setup and no
 * video-generation capability, so faking a URL here would silently break the
 * player (or worse, point at something that looks real but isn't). Exactly
 * like recognize.service.ts's STUB/MOCK for image recognition, this is a
 * clearly-labeled, deliberate gap: `videoUrl` is a REAL field, shaped exactly
 * like it would be if a real video existed (a plain URL string), and it is
 * always `null` in this seeded dataset. The frontend (TechniqueDetailScreen)
 * must render an explicit "vídeo não disponível nesta versão" placeholder
 * when it's null, never a broken/blank player. Swap in real URLs (e.g. from
 * an uploaded-video pipeline) whenever that infrastructure exists — nothing
 * else in this module needs to change.
 * ============================================================================
 *
 * `matchTerms` — the keyword variants (normalized via normalizeText, so
 * accents/case don't matter) that count as "this step mentions the
 * technique". Kept deliberately small (infinitive + a couple of common
 * conjugations actually used in this app's recipe steps) — this is a plain
 * keyword list, not a stemmer or NLP model, by design (see
 * `deriveTechniqueIds`'s doc comment in techniques.service.ts for how it's
 * used).
 */
import { normalizeText } from '../../utils/normalize';
import { Technique } from './techniques.types';

interface TechniqueDef extends Technique {
  matchTerms: string[];
}

const TECHNIQUE_DEFS: TechniqueDef[] = [
  {
    id: 'refogar',
    name: 'Refogar',
    description:
      'Cozinhar um ingrediente (classicamente cebola e alho) rapidamente em pouca gordura, em fogo médio, mexendo com frequência até amolecer e ficar translúcido — é a base aromática da maior parte dos pratos salgados da cozinha brasileira. Diferente de fritar, o objetivo não é dourar fortemente nem criar crosta, e sim liberar sabor sem queimar.',
    videoUrl: null,
    matchTerms: ['refogar', 'refogue', 'refogando', 'refogado', 'refogada', 'refogados', 'refogadas'],
  },
  {
    id: 'saltear',
    name: 'Saltear',
    description:
      'Cozinhar pedaços pequenos de um ingrediente rapidamente em fogo alto, com pouca gordura, mexendo ou "saltando" o alimento na frigideira com frequência. O calor intenso e o tempo curto douram a superfície mantendo o interior macio e suculento, preservando textura e cor dos vegetais.',
    videoUrl: null,
    matchTerms: ['saltear', 'salteie', 'salteando', 'salteado', 'salteada', 'salteados', 'salteadas'],
  },
  {
    id: 'assar',
    name: 'Assar',
    description:
      'Cozinhar com calor seco e indireto, normalmente dentro de um forno, onde o ar quente envolve o alimento por todos os lados. É um método mais lento que grelhar ou saltear, ideal para cortes maiores de carne, massas e preparações que precisam de cocção uniforme e desenvolvimento de crosta externa sem perder umidade interna.',
    videoUrl: null,
    matchTerms: ['assar', 'asse', 'assando', 'assado', 'assada', 'assados', 'assadas'],
  },
  {
    id: 'grelhar',
    name: 'Grelhar',
    description:
      'Cozinhar diretamente sobre (ou sob) uma fonte de calor seco e intenso — uma grelha, chapa estriada ou brasa — que sela rapidamente a superfície do alimento e cria as marcas características de grelhado. O calor direto e alto é o que diferencia essa técnica de assar, resultando em uma crosta mais marcada em menos tempo.',
    videoUrl: null,
    matchTerms: ['grelhar', 'grelhe', 'grelhando', 'grelhado', 'grelhada', 'grelhados', 'grelhadas'],
  },
  {
    id: 'reduzir',
    name: 'Reduzir',
    description:
      'Ferver um líquido (caldo, molho, vinho) sem tampa, em fogo médio a alto, para evaporar parte da água e concentrar sabor, cor e espessura. Quanto mais o líquido reduz, mais intenso e encorpado fica o resultado — técnica central para finalizar molhos e caldos de forma mais rápida do que esperar a evaporação natural.',
    videoUrl: null,
    matchTerms: ['reduzir', 'reduza', 'reduzindo', 'reduzido', 'reduzida', 'reduzidos', 'reduzidas'],
  },
  {
    id: 'flambar',
    name: 'Flambar',
    description:
      'Adicionar uma bebida alcoólica (rum, conhaque, vinho fortificado) a uma panela quente e atear fogo propositalmente, queimando o álcool enquanto preserva seu aroma no prato. Usada tanto em preparações salgadas quanto em sobremesas; exige cuidado — a chama deve ser afastada do rosto e de materiais inflamáveis próximos.',
    videoUrl: null,
    matchTerms: ['flambar', 'flambe', 'flambando', 'flambado', 'flambada', 'flambados', 'flambadas'],
  },
  {
    id: 'escalfar',
    name: 'Escalfar',
    description:
      'Cozinhar um alimento delicado (ovos, peixes) totalmente submerso em um líquido mantido logo abaixo do ponto de fervura — com bolhas suaves, nunca fervendo com força. O calor baixo e constante cozinha por igual sem ressecar ou desmanchar o alimento, preservando uma textura macia e úmida.',
    videoUrl: null,
    matchTerms: ['escalfar', 'escalfe', 'escalfando', 'escalfado', 'escalfada', 'escalfados', 'escalfadas'],
  },
  {
    id: 'marinar',
    name: 'Marinar',
    description:
      'Deixar um ingrediente de molho em um líquido temperado (geralmente combinando um ácido, gordura e especiarias) por um período antes de cozinhar, para adicionar sabor e, em alguns casos, amaciar a fibra do alimento. O tempo de marinada varia de poucos minutos (vegetais, peixes delicados) a várias horas (carnes mais firmes).',
    videoUrl: null,
    matchTerms: ['marinar', 'marine', 'marinando', 'marinado', 'marinada', 'marinados', 'marinadas'],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripMatchTerms({ matchTerms: _matchTerms, ...technique }: TechniqueDef): Technique {
  return technique;
}

export const techniquesRepository = {
  list(): Technique[] {
    return TECHNIQUE_DEFS.map(stripMatchTerms);
  },

  findById(id: string): Technique | undefined {
    const norm = normalizeText(id);
    const def = TECHNIQUE_DEFS.find((t) => normalizeText(t.id) === norm);
    return def ? stripMatchTerms(def) : undefined;
  },

  /**
   * Deterministic, real (not mocked) keyword match: scans `stepTexts` for any
   * of each technique's `matchTerms` (case/accent-insensitive, whole-word) and
   * returns the ids of every technique mentioned at least once. This is what
   * auto-associates a technique to a recipe (US-069's "o sistema deve
   * associar automaticamente a técnica a toda receita que a utiliza") —
   * called from recipes.repository.ts on create/replace.
   */
  deriveTechniqueIds(stepTexts: string[]): string[] {
    const normalizedSteps = stepTexts.map(normalizeText);
    const matches: string[] = [];
    for (const def of TECHNIQUE_DEFS) {
      const found = def.matchTerms.some((term) => {
        const pattern = new RegExp(`\\b${escapeRegex(normalizeText(term))}\\b`);
        return normalizedSteps.some((text) => pattern.test(text));
      });
      if (found) matches.push(def.id);
    }
    return matches;
  },
};
