/**
 * Shared "colored card with text" PNG renderer — built after discovering
 * `ffmpeg-static`'s Linux binary (used by video.service.ts) ships without the
 * `drawtext` filter at all (needs libharfbuzz/libfreetype, which minimal
 * static ffmpeg builds typically omit). Rather than fighting ffmpeg's
 * filters, text/graphics are rendered here with `sharp` (bundles its own
 * complete image stack, no system packages needed — the same reason `sharp`
 * is the standard choice for this on serverless/minimal Linux containers),
 * and ffmpeg is only ever asked to turn an already-finished PNG into a video
 * frame or serve it directly — never to draw anything itself.
 *
 * FONT LOADING — verified empirically, not assumed: sharp renders SVG text
 * through librsvg, which resolves fonts via `fontconfig` by family name, NOT
 * by loading whatever a `@font-face { src: url(...) }` points at — an
 * embedded/base64 font in the SVG is silently ignored (confirmed by
 * rendering a sample locally: it fell back to a default font instead of the
 * embedded DejaVu Sans). Sharp's own docs call this out explicitly for
 * serverless/no-root environments (exactly Render's case here) and recommend
 * pointing `FONTCONFIG_PATH` at a `fonts.conf` that registers a bundled font
 * directory — no apt-get/root access needed, since sharp bundles fontconfig
 * itself rather than relying on the OS having it. That's what `ensureFontconfigured()`
 * below does, once per process, before the first render.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const FONT_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
/** DejaVu Sans's real internal family name — what fontconfig/librsvg matches on, independent of the .ttf filename. */
const FONT_FAMILY = 'DejaVu Sans';

let fontconfigured = false;

function ensureFontconfigured(): void {
  if (fontconfigured) return;
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sabores-fontconfig-'));
  const cacheDir = path.join(configDir, 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const fontsConf = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>${FONT_DIR}</dir>
  <cachedir>${cacheDir}</cachedir>
</fontconfig>`;
  fs.writeFileSync(path.join(configDir, 'fonts.conf'), fontsConf, 'utf-8');
  process.env.FONTCONFIG_PATH = configDir;
  fontconfigured = true;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface RenderCardOptions {
  width: number;
  height: number;
  backgroundColor: string;
  /** Already word-wrapped — one <tspan> per entry, vertically centered as a block. */
  lines: string[];
  fontSize?: number;
  lineSpacing?: number;
  textColor?: string;
}

/** Renders a solid-color card with centered, word-wrapped text to a PNG buffer. */
export async function renderCard(options: RenderCardOptions): Promise<Buffer> {
  ensureFontconfigured();

  const {
    width,
    height,
    backgroundColor,
    lines,
    fontSize = 46,
    lineSpacing = 1.25,
    textColor = '#FFFFFF',
  } = options;

  const lineHeight = fontSize * lineSpacing;
  const blockHeight = lines.length * lineHeight;
  const firstBaselineY = height / 2 - blockHeight / 2 + fontSize * 0.8;

  const tspans = lines
    .map((line, i) => `<tspan x="50%" y="${firstBaselineY + i * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="${backgroundColor}" />
      <text
        font-family="${FONT_FAMILY}"
        font-size="${fontSize}"
        fill="${textColor}"
        text-anchor="middle"
      >${tspans}</text>
    </svg>
  `;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
