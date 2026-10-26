import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '../../utils/AppError';

// __dirname is src/modules/uploads (or dist/modules/uploads once built) —
// going up three levels lands on app/backend, so uploads sit in data/ next
// to db.json (see db/persistence.ts).
export const UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'data', 'uploads');

/** Public path prefix the files are served under (see app.ts). */
export const UPLOADS_PUBLIC_PREFIX = '/uploads';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export const uploadsService = {
  /** Writes an uploaded image to disk and returns the relative URL to store on the recipe. */
  saveImage(file: Express.Multer.File): { url: string } {
    const ext = EXTENSIONS[file.mimetype];
    if (!ext) {
      throw AppError.badRequest(`Formato de imagem não suportado: "${file.mimetype}". Use JPG, PNG ou WEBP.`);
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    const fileName = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, fileName), file.buffer);
    return { url: `${UPLOADS_PUBLIC_PREFIX}/${fileName}` };
  },

  /** Best-effort removal of a previously uploaded image (e.g. when its recipe is deleted). */
  deleteImage(url: string): void {
    if (!url.startsWith(`${UPLOADS_PUBLIC_PREFIX}/`)) return;
    const fileName = path.basename(url);
    try {
      fs.rmSync(path.join(UPLOADS_DIR, fileName), { force: true });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[uploads] Não foi possível remover a imagem', fileName, err);
    }
  },
};
