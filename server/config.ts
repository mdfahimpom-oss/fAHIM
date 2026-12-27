import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const PORT = Number(process.env.PORT || 3000);
export const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 100);
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export const STORAGE_ROOT = path.resolve(
  process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'vip-fahim-ai-studio')
);
export const UPLOADS_DIR = path.join(STORAGE_ROOT, 'uploads');
export const OUTPUTS_DIR = path.join(STORAGE_ROOT, 'outputs');

for (const dir of [STORAGE_ROOT, UPLOADS_DIR, OUTPUTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Ensures any file path derived from user input stays strictly inside baseDir.
 */
export function resolveSafePath(baseDir: string, filename: string): string | null {
  const safeBase = path.basename(filename);
  if (!safeBase || safeBase === '.' || safeBase === '..' || safeBase.includes('\0')) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(resolvedBase, safeBase);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolved;
}

export function sanitizeId(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

/**
 * Remove temporary files older than maxAgeMs to keep container disk clean.
 */
export function cleanupOldFiles(maxAgeMs = 2 * 60 * 60 * 1000): number {
  let removed = 0;
  const now = Date.now();
  for (const dir of [UPLOADS_DIR, OUTPUTS_DIR]) {
    try {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        try {
          const stat = fs.statSync(full);
          if (stat.isFile() && now - stat.mtimeMs > maxAgeMs) {
            fs.unlinkSync(full);
            removed++;
          }
        } catch {
          // ignore transient deletion races
        }
      }
    } catch {
      // ignore missing dir
    }
  }
  return removed;
}

let cachedBinaryStatus: { ffmpeg: boolean; ffprobe: boolean; ffmpegVersion: string } | null = null;

export async function getMediaBinariesStatus() {
  if (cachedBinaryStatus) return cachedBinaryStatus;
  let ffmpeg = false;
  let ffprobe = false;
  let ffmpegVersion = '';

  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    ffmpeg = true;
    ffmpegVersion = stdout.split('\n')[0]?.trim() || 'ffmpeg available';
  } catch {
    ffmpeg = false;
  }

  try {
    await execFileAsync('ffprobe', ['-version'], { timeout: 5000 });
    ffprobe = true;
  } catch {
    ffprobe = false;
  }

  cachedBinaryStatus = { ffmpeg, ffprobe, ffmpegVersion };
  return cachedBinaryStatus;
}

export function getEnvStatus() {
  return {
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    hasOpenAIKey: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim().length > 0),
    defaultProvider: (process.env.DEFAULT_AI_PROVIDER === 'openai' && process.env.OPENAI_API_KEY)
      ? 'openai'
      : 'gemini',
  };
}
