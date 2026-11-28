import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// ffmpeg-static's own .d.ts exports `string | null` (null only if a platform
// binary genuinely isn't bundled, which never happens on Render's Linux x64).
import ffmpegPath from 'ffmpeg-static';
import { AppError } from '../../utils/AppError';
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
 */
const VIDEO_CACHE_DIR = path.join(__dirname, '..', '..', '..', 'data', 'videos');
const FONT_PATH = path.join(__dirname, '..', '..', '..', 'assets', 'fonts', 'DejaVuSans.ttf');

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
  bake: '0xE8A33D',
  chop: '0x4A90D9',
  mix: '0x7FB069',
  boil: '0xD9534F',
  generic: '0x6B5B95',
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

/** Greedy word-wrap (ffmpeg's drawtext has no built-in wrapping) — truncates with "…" past MAX_LINES. */
function wrapText(text: string): string {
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
  return lines.join('\n');
}

function stepDurationSeconds(text: string): number {
  const estimate = Math.round(text.length / 18);
  return Math.min(MAX_STEP_SECONDS, Math.max(MIN_STEP_SECONDS, estimate));
}

/**
 * ffmpeg's filter-option mini-language treats `:` as the option separator —
 * a bare path breaks on both a Windows drive letter (`C:/...`, only relevant
 * running this locally via `npm run dev`; Render's Linux paths never have
 * one) and on spaces in a containing folder name. Wrapping the whole value
 * in single quotes (ffmpeg's own recommended escaping, see
 * https://ffmpeg.org/ffmpeg-filters.html#Notes-on-filtergraph-escaping)
 * sidesteps both at once, rather than backslash-escaping each special
 * character (which this module tried first and which mis-parses on a
 * Windows path — verified by hand while building this feature).
 */
function escapeFilterPath(absolutePath: string): string {
  const forwardSlashed = absolutePath.replace(/\\/g, '/');
  return `'${forwardSlashed.replace(/'/g, "'\\''")}'`;
}

/**
 * Same single-quote escaping as escapeFilterPath, for an arbitrary caption
 * string instead of a path. Deliberately `text=` (inline), NOT `textfile=`:
 * this ffmpeg-static build's drawtext rejects `textfile` outright with
 * "Both text and text file provided" even with no `text` option present at
 * all (verified by hand — looks like a quirk of this specific build's
 * drawtext defaults, not a quoting bug on this module's side). `text=` with
 * literal embedded newlines works and renders multi-line exactly the same.
 */
function escapeDrawtext(text: string): string {
  const backslashed = text.replace(/\\/g, '\\\\').replace(/%/g, '\\%');
  return `'${backslashed.replace(/'/g, "'\\''")}'`;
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

function buildStepSegment(step: RecipeStep, index: number, workDir: string): string {
  const color = CATEGORY_COLORS[categorizeStep(step.text)];
  const duration = stepDurationSeconds(step.text);
  const caption = `Etapa ${index + 1}\n\n${wrapText(step.text)}`;

  const segmentFile = path.join(workDir, `segment-${index}.mp4`);
  const drawtext = [
    `fontfile=${escapeFilterPath(FONT_PATH)}`,
    `text=${escapeDrawtext(caption)}`,
    'fontcolor=white',
    'fontsize=46',
    'line_spacing=14',
    'x=(w-text_w)/2',
    'y=(h-text_h)/2',
    'box=1',
    'boxcolor=black@0.35',
    'boxborderw=24',
  ].join(':');

  runFfmpeg([
    '-y',
    '-f', 'lavfi',
    '-i', `color=c=${color}:s=${WIDTH}x${HEIGHT}:d=${duration}:r=${FPS}`,
    '-vf', `drawtext=${drawtext}`,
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
  getOrGenerate(recipeId: string, title: string, steps: RecipeStep[]): string {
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
      const segmentFiles = orderedSteps.map((step, index) => buildStepSegment(step, index, workDir));
      concatSegments(segmentFiles, workDir, outputFile);
      return outputFile;
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  },
};
