import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// ffmpeg-static's own .d.ts exports `string | null` (null only if a platform
// binary genuinely isn't bundled, which never happens on Render's Linux x64).
import ffmpegPath from 'ffmpeg-static';
import { AppError } from '../../utils/AppError';
import { renderCard } from '../../utils/renderCard';
import { RecipeStep } from './recipes.types';

/**
 * US-040 — real, generated .mp4 recipe walkthrough.
 *
 * HONESTY NOTE (same spirit as stepIllustration.ts/assistant.service.ts):
 * this produces a REAL video file, not a mock — but it is a SILENT slideshow
 * (one colored card per step, with the instruction text burned in as a
 * caption), not a narrated one. There is no server-side text-to-speech in
 * this project: the existing audio narration (expo-speech, see
 * GuidedCookingScreen.tsx) only runs live on the user's own phone and can't
 * be reused here without a real TTS engine/API, which is out of scope
 * (costs money or needs native deps neither this backend nor Render's free
 * tier has). Live audio narration during guided cooking remains the only
 * audio experience for now; this export is a visual-only artifact.
 *
 * Cache directory follows the exact same non-persistent-disk caveat as
 * uploads.service.ts's UPLOADS_DIR: fine for this scope (a regenerable
 * derived file, not user data), but it WILL be wiped on the next Render
 * free-tier restart/redeploy — regenerating it is cheap, so that's fine.
 *
 * TEXT RENDERING: each step's caption card is rendered to a PNG by
 * `utils/renderCard.ts` (sharp), NOT by ffmpeg's `drawtext` filter — the
 * `ffmpeg-static` Linux binary this module shells out to doesn't include
 * `drawtext` at all (confirmed in production: "No such filter: 'drawtext'").
 * ffmpeg is only ever asked to turn an already-finished PNG into a short
 * video clip (`-loop 1 -i <png>`) and to concatenate clips — never to draw
 * anything itself.
 */
const VIDEO_CACHE_DIR = path.join(__dirname, '..', '..', '..', 'data', 'videos');

const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 24;
const MIN_STEP_SECONDS = 2;
const MAX_STEP_SECONDS = 6;
/** Caps total runtime for a very long recipe — only the first N steps are included. */
const MAX_STEPS = 10;
const CHARS_PER_LINE = 26;
const MAX_LINES = 7;

type StepCategory = 'bake' | 'chop' | 'mix' | 'boil' | 'generic';

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// Mirrors frontend/src/utils/stepIllustration.ts's categorizeStep/keywords —
// duplicated rather than imported because the backend and frontend are
// separate TS projects/builds; keep the two keyword lists in sync by hand.
const CATEGORY_RULES: Array<{ category: StepCategory; keywords: string[] }> = [
  { category: 'bake', keywords: ['forno', 'asse', 'assar', 'assado', 'gratine'] },
  { category: 'chop', keywords: ['corte', 'pique', 'fatie', 'rale', 'descasque', 'retalhe'] },
  { category: 'mix', keywords: ['mexa', 'bata', 'misture', 'incorpore', 'amasse'] },
  { category: 'boil', keywords: ['ferva', 'fervendo', 'cozinhe', 'cozinhar', 'refogue', 'frite'] },
];

/** One background color per category — same four-plus-generic split as stepIllustration.ts's icon categories. */
const CATEGORY_COLORS: Record<StepCategory, string> = {
  bake: '#E8A33D',
  chop: '#4A90D9',
  mix: '#7FB069',
  boil: '#D9534F',
  generic: '#6B5B95',
};

function categorizeStep(stepText: string): StepCategory {
  const normalized = normalize(stepText);
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((keyword) => normalized.includes(normalize(keyword)))) {
      return rule.category;
    }
  }
  return 'generic';
}

/** Greedy word-wrap (renderCard has no built-in wrapping) — truncates with "…" past MAX_LINES. */
function wrapText(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > CHARS_PER_LINE && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
    if (lines.length === MAX_LINES) break;
  }
  if (lines.length < MAX_LINES && current) lines.push(current);
  if (lines.length === MAX_LINES && words.join(' ').length > lines.join(' ').length) {
    lines[lines.length - 1] = `${lines[lines.length - 1]}…`;
  }
  return lines;
}

function stepDurationSeconds(text: string): number {
  const estimate = Math.round(text.length / 18);
  return Math.min(MAX_STEP_SECONDS, Math.max(MIN_STEP_SECONDS, estimate));
}

function runFfmpeg(args: string[]): void {
  if (!ffmpegPath) {
    throw AppError.badRequest('Geração de vídeo indisponível neste ambiente (binário do ffmpeg não encontrado).');
  }
  const result = spawnSync(ffmpegPath, args, { windowsHide: true });
  if (result.status !== 0) {
    throw AppError.badRequest(
      `Falha ao gerar o vídeo da receita: ${result.stderr?.toString().slice(-500) ?? 'erro desconhecido do ffmpeg'}`
    );
  }
}

async function buildStepSegment(step: RecipeStep, index: number, workDir: string): Promise<string> {
  const color = CATEGORY_COLORS[categorizeStep(step.text)];
  const duration = stepDurationSeconds(step.text);
  const captionLines = [`Etapa ${index + 1}`, '', ...wrapText(step.text)];

  const cardPng = await renderCard({
    width: WIDTH,
    height: HEIGHT,
    backgroundColor: color,
    lines: captionLines,
    fontSize: 46,
    textColor: '#FFFFFF',
  });
  const cardFile = path.join(workDir, `card-${index}.png`);
  fs.writeFileSync(cardFile, cardPng);

  const segmentFile = path.join(workDir, `segment-${index}.mp4`);
  runFfmpeg([
    '-y',
    '-loop', '1',
    '-i', cardFile,
    '-t', String(duration),
    '-r', String(FPS),
    '-pix_fmt', 'yuv420p',
    segmentFile,
  ]);

  return segmentFile;
}

function concatSegments(segmentFiles: string[], workDir: string, outputFile: string): void {
  const listFile = path.join(workDir, 'concat-list.txt');
  const listContents = segmentFiles.map((file) => `file '${file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(listFile, listContents, 'utf-8');

  runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', outputFile]);
}

export const videoService = {
  /** Generates (or returns the cached) .mp4 path for this recipe's current steps. Caller is responsible for the recipe existing/being viewable (see video.controller.ts). */
  async getOrGenerate(recipeId: string, title: string, steps: RecipeStep[]): Promise<string> {
    if (!fs.existsSync(VIDEO_CACHE_DIR)) {
      fs.mkdirSync(VIDEO_CACHE_DIR, { recursive: true });
    }
    // Content-addressed cache key: any edit to title/steps naturally busts the
    // cache (new hash) instead of needing explicit invalidation bookkeeping.
    const fingerprint = crypto
      .createHash('sha1')
      .update(JSON.stringify({ title, steps: steps.map((s) => ({ id: s.id, text: s.text })) }))
      .digest('hex')
      .slice(0, 16);
    const outputFile = path.join(VIDEO_CACHE_DIR, `${recipeId}-${fingerprint}.mp4`);
    if (fs.existsSync(outputFile)) {
      return outputFile;
    }

    if (steps.length === 0) {
      throw AppError.badRequest('Esta receita não tem etapas de preparo cadastradas — não há o que gerar em vídeo.');
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sabores-video-'));
    try {
      const orderedSteps = [...steps].sort((a, b) => a.order - b.order).slice(0, MAX_STEPS);
      const segmentFiles: string[] = [];
      // Sequential, not Promise.all: each step shells out to ffmpeg via
      // spawnSync (blocking), so there's no real concurrency to gain, and
      // writing N card PNGs into the same workDir at once would just add
      // memory pressure for nothing.
      for (let index = 0; index < orderedSteps.length; index++) {
        segmentFiles.push(await buildStepSegment(orderedSteps[index], index, workDir));
      }
      concatSegments(segmentFiles, workDir, outputFile);
      return outputFile;
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  },
};
