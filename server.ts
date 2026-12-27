import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  PORT,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  UPLOADS_DIR,
  OUTPUTS_DIR,
  resolveSafePath,
  sanitizeId,
  cleanupOldFiles,
  getMediaBinariesStatus,
  getEnvStatus,
} from './server/config.js';
import {
  AVAILABLE_MODELS,
  generateTextUnified,
  streamTextUnified,
  testProviderConnection,
  generateSpeechGemini,
  transcribeAudioGemini,
  generateImageGemini,
  editImageGemini,
  generateMusicGemini,
  type AIProviderId,
  type ChatTurnMessage,
} from './server/ai-providers.js';
import {
  probeVideo,
  generateSampleVideo,
  extractFrame,
  extractAudioForTranscription,
  executeVideoEdit,
  mergeVideos,
  synthesizeAudioTone,
  buildSrtFromText,
  type VideoEditOptions,
  type VideoProbeInfo,
} from './server/video-engine.js';
import {
  inspectImage,
  processImageEdit,
  createThumbnailComposite,
  generateSampleCanvasImage,
  type ImageEditOptions,
} from './server/image-engine.js';
import { planTaskExecution, planVideoEdit } from './server/task-engine.js';

const app = express();
app.use(express.json({ limit: '25mb' }));
app.set('trust proxy', 1);

// Simple in-memory rate limiter for /api routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMin = 120) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'local';
    const now = Date.now();
    const bucket = rateBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxPerMin) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and retry.' });
      return;
    }
    next();
  };
}
app.use('/api', rateLimit(140));

// Automatic periodic temp file cleanup (every 30 min, delete files > 2h old)
setInterval(() => {
  cleanupOldFiles(2 * 60 * 60 * 1000);
}, 30 * 60 * 1000);

// Multer storage with safe random filenames
const ALLOWED_EXT = new Set([
  '.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v',
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.mp3', '.wav', '.m4a', '.ogg', '.aac',
  '.pdf', '.txt', '.md', '.csv', '.json', '.js', '.ts', '.tsx', '.py', '.html', '.css',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.bin';
    const id = crypto.randomBytes(10).toString('hex');
    cb(null, `${Date.now()}-${id}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      cb(new Error(`Unsupported file extension: ${ext || 'unknown'}`));
      return;
    }
    cb(null, true);
  },
});

function parseProvider(raw: unknown): AIProviderId {
  return raw === 'openai' ? 'openai' : 'gemini';
}

// Track real FFmpeg jobs for SSE progress streaming
interface VideoJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'error';
  percent: number;
  stage: string;
  outputUrl?: string;
  outputFilename?: string;
  srtUrl?: string | null;
  appliedSteps?: string[];
  probe?: VideoProbeInfo;
  error?: string;
  listeners: Set<Response>;
}

const videoJobs = new Map<string, VideoJob>();

function emitJob(job: VideoJob) {
  const payload = JSON.stringify({
    id: job.id,
    status: job.status,
    percent: job.percent,
    stage: job.stage,
    outputUrl: job.outputUrl,
    outputFilename: job.outputFilename,
    srtUrl: job.srtUrl,
    appliedSteps: job.appliedSteps,
    probe: job.probe,
    error: job.error,
  });
  for (const res of job.listeners) {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch {
      job.listeners.delete(res);
    }
  }
}

// --- Safe file streaming with Range support for video scrubbing ---
function serveConfinedFile(baseDir: string, req: Request, res: Response, forceDownload = false) {
  const filename = String(req.params.filename || '');
  const fullPath = resolveSafePath(baseDir, filename);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const stat = fs.statSync(fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.srt': 'application/x-subrip; charset=utf-8',
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  if (forceDownload || req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(fullPath)}"`);
  }

  const range = req.headers.range;
  if (range && contentType.startsWith('video/')) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
      res.status(416).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(fullPath).pipe(res);
}

app.get('/api/files/uploads/:filename', (req, res) => serveConfinedFile(UPLOADS_DIR, req, res));
app.get('/api/files/outputs/:filename', (req, res) => serveConfinedFile(OUTPUTS_DIR, req, res));

// --- My Creations Gallery ---
app.get('/api/creations', (_req, res) => {
  try {
    const entries = fs.readdirSync(OUTPUTS_DIR);
    const items = entries
      .filter((name) => {
        const ext = path.extname(name).toLowerCase();
        return ['.mp4', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav', '.srt'].includes(ext);
      })
      .filter((name) => !name.endsWith('-thumb.jpg'))
      .map((name) => {
        const full = path.join(OUTPUTS_DIR, name);
        const stat = fs.statSync(full);
        const ext = path.extname(name).toLowerCase();
        const kind = ext === '.mp4'
          ? 'video'
          : ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)
            ? 'image'
            : ['.mp3', '.wav'].includes(ext)
              ? 'audio'
              : 'subtitle';
        return {
          filename: name,
          kind,
          size: stat.size,
          createdAt: stat.mtimeMs,
          url: `/api/files/outputs/${name}`,
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60);

    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list creations' });
  }
});

app.delete('/api/creations/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  const fullPath = resolveSafePath(OUTPUTS_DIR, filename);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Creation not found.' });
    return;
  }
  try {
    fs.unlinkSync(fullPath);
    res.json({ ok: true, filename: path.basename(fullPath) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete creation' });
  }
});

// --- Status & Provider Test ---
app.get('/api/status', async (_req, res) => {
  try {
    const binaries = await getMediaBinariesStatus();
    const env = getEnvStatus();
    res.json({
      name: '〆VIP FAHIM〆 AI STUDIO',
      maxUploadMb: MAX_UPLOAD_MB,
      providers: {
        gemini: { configured: env.hasGeminiKey },
        openai: { configured: env.hasOpenAIKey },
      },
      defaultProvider: env.defaultProvider,
      capabilities: {
        ffmpeg: binaries.ffmpeg,
        ffprobe: binaries.ffprobe,
        ffmpegVersion: binaries.ffmpegVersion,
        sharp: true,
        searchGrounding: env.hasGeminiKey,
        tts: env.hasGeminiKey,
        transcription: env.hasGeminiKey,
        imageGen: env.hasGeminiKey,
        musicSynth: binaries.ffmpeg,
      },
      models: AVAILABLE_MODELS,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Status check failed' });
  }
});

app.post('/api/providers/test', async (req, res) => {
  const provider = parseProvider(req.body?.provider);
  const result = await testProviderConnection(provider);
  res.status(result.ok ? 200 : 400).json(result);
});

// --- Chat & Unified Generation ---
app.post('/api/chat', async (req, res) => {
  try {
    const { provider, model, systemInstruction, messages, enableSearch, thinkingLevel } = req.body as {
      provider?: AIProviderId;
      model?: string;
      systemInstruction?: string;
      messages?: ChatTurnMessage[];
      enableSearch?: boolean;
      thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const result = await generateTextUnified({
      provider: parseProvider(provider),
      model,
      systemInstruction,
      messages,
      enableSearch: Boolean(enableSearch),
      thinkingLevel,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Generation failed' });
  }
});

app.post('/api/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const controller = new AbortController();
  res.on('close', () => controller.abort());

  try {
    const { provider, model, systemInstruction, messages, enableSearch, thinkingLevel } = req.body as {
      provider?: AIProviderId;
      model?: string;
      systemInstruction?: string;
      messages?: ChatTurnMessage[];
      enableSearch?: boolean;
      thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: 'Messages array is required.' })}\n\n`);
      res.end();
      return;
    }

    const result = await streamTextUnified(
      {
        provider: parseProvider(provider),
        model,
        systemInstruction,
        messages,
        enableSearch: Boolean(enableSearch),
        thinkingLevel,
      },
      {
        signal: controller.signal,
        onDelta: (delta) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
          }
        },
        onSources: (sources) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ type: 'sources', sources })}\n\n`);
          }
        },
      }
    );

    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type: 'done', model: result.model, sources: result.sources })}\n\n`);
      res.end();
    }
  } catch (err) {
    if (!res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({
          type: 'error',
          error: err instanceof Error ? err.message : 'Streaming failed',
        })}\n\n`
      );
      res.end();
    }
  }
});

// --- AI Task Execution Engine Router ---
app.post('/api/task/plan', async (req, res) => {
  try {
    const { instruction, provider, model, hasVideo, hasImage, hasPdf } = req.body;
    if (!instruction || typeof instruction !== 'string') {
      res.status(400).json({ error: 'Instruction is required.' });
      return;
    }
    const plan = await planTaskExecution({
      instruction: instruction.trim(),
      provider: parseProvider(provider),
      model,
      hasVideo: Boolean(hasVideo),
      hasImage: Boolean(hasImage),
      hasPdf: Boolean(hasPdf),
    });
    res.json(plan);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Task planning failed' });
  }
});

// --- REAL VIDEO STUDIO ROUTES (FFmpeg + FFprobe) ---
app.post('/api/video/upload', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No video file uploaded.' });
      return;
    }
    const probe = await probeVideo(req.file.path);
    const thumbFilename = `${path.basename(req.file.filename, path.extname(req.file.filename))}-thumb.jpg`;
    const thumbPath = path.join(OUTPUTS_DIR, thumbFilename);
    let thumbnailUrl: string | null = null;
    try {
      await extractFrame(req.file.path, Math.min(1, probe.duration * 0.25), thumbPath);
      thumbnailUrl = `/api/files/outputs/${thumbFilename}`;
    } catch {
      thumbnailUrl = null;
    }

    res.json({
      filename: req.file.filename,
      originalName: req.file.originalname,
      videoUrl: `/api/files/uploads/${req.file.filename}`,
      thumbnailUrl,
      probe,
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Video inspection failed' });
  }
});

app.post('/api/video/sample', async (_req, res) => {
  try {
    const outPath = await generateSampleVideo(`sample-${Date.now()}`);
    const filename = path.basename(outPath);
    const probe = await probeVideo(outPath);
    const thumbFilename = `${path.basename(filename, '.mp4')}-thumb.jpg`;
    const thumbPath = path.join(OUTPUTS_DIR, thumbFilename);
    await extractFrame(outPath, 2, thumbPath);

    res.json({
      filename,
      originalName: 'studio-sample-clip.mp4',
      sourceDir: 'outputs',
      videoUrl: `/api/files/outputs/${filename}`,
      thumbnailUrl: `/api/files/outputs/${thumbFilename}`,
      probe,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Sample generation failed' });
  }
});

app.post('/api/video/music-upload', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No audio file uploaded.' });
      return;
    }
    res.json({
      filename: req.file.filename,
      originalName: req.file.originalname,
      url: `/api/files/uploads/${req.file.filename}`,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Audio upload failed' });
  }
});

function locateVideoFile(filename: string, sourceDir?: string): string | null {
  if (sourceDir === 'outputs') {
    const p = resolveSafePath(OUTPUTS_DIR, filename);
    if (p && fs.existsSync(p)) return p;
  }
  const u = resolveSafePath(UPLOADS_DIR, filename);
  if (u && fs.existsSync(u)) return u;
  const o = resolveSafePath(OUTPUTS_DIR, filename);
  if (o && fs.existsSync(o)) return o;
  return null;
}

app.post('/api/video/plan', async (req, res) => {
  try {
    const { instruction, filename, sourceDir, provider, model } = req.body;
    if (!instruction || !filename) {
      res.status(400).json({ error: 'Video filename and instruction are required.' });
      return;
    }
    const videoPath = locateVideoFile(String(filename), sourceDir);
    if (!videoPath) {
      res.status(404).json({ error: 'Video file not found on server.' });
      return;
    }
    const probe = await probeVideo(videoPath);
    const plan = await planVideoEdit({
      instruction: String(instruction),
      durationSec: probe.duration,
      width: probe.width,
      height: probe.height,
      hasAudio: probe.hasAudio,
      provider: parseProvider(provider),
      model,
    });
    res.json({ plan, probe });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI edit plan failed' });
  }
});

app.post('/api/video/transcribe', async (req, res) => {
  try {
    const { filename, sourceDir, language } = req.body;
    const videoPath = locateVideoFile(String(filename || ''), sourceDir);
    if (!videoPath) {
      res.status(404).json({ error: 'Video file not found.' });
      return;
    }
    const probe = await probeVideo(videoPath);
    if (!probe.hasAudio) {
      res.status(400).json({ error: 'This video does not contain an audio track to transcribe.' });
      return;
    }

    const tmpAudio = path.join(OUTPUTS_DIR, `transcribe-${Date.now()}.mp3`);
    try {
      await extractAudioForTranscription(videoPath, tmpAudio);
      const audioBytes = fs.readFileSync(tmpAudio);
      const prompt = language === 'bn'
        ? 'Transcribe this audio accurately into Bengali captions (short lines separated by newlines). If English is spoken, translate naturally into Bengali.'
        : 'Transcribe this audio accurately into concise subtitle lines separated by newlines (maximum 8 words per line).';
      const transcript = await transcribeAudioGemini({
        base64: audioBytes.toString('base64'),
        mimeType: 'audio/mp3',
        prompt,
      });
      const srt = buildSrtFromText(transcript.text, probe.duration);
      res.json({ text: transcript.text, srt, model: transcript.model });
    } finally {
      if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
    }
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed' });
  }
});

app.post('/api/video/edit', async (req, res) => {
  try {
    const { filename, sourceDir, options, musicFilename } = req.body as {
      filename?: string;
      sourceDir?: string;
      options?: VideoEditOptions;
      musicFilename?: string;
    };

    if (!filename) {
      res.status(400).json({ error: 'Video filename is required.' });
      return;
    }
    const inputPath = locateVideoFile(filename, sourceDir);
    if (!inputPath) {
      res.status(404).json({ error: 'Source video not found. Please re-upload.' });
      return;
    }

    const probe = await probeVideo(inputPath);
    const jobId = sanitizeId(`job-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    const outFilename = `edited-${jobId}.mp4`;
    const outputPath = path.join(OUTPUTS_DIR, outFilename);

    const editOpts: VideoEditOptions = { ...(options || {}) };
    if (musicFilename) {
      const mPath = locateVideoFile(musicFilename);
      if (mPath) editOpts.musicPath = mPath;
    }

    const job: VideoJob = {
      id: jobId,
      status: 'running',
      percent: 2,
      stage: 'Queued for FFmpeg processing',
      listeners: new Set(),
    };
    videoJobs.set(jobId, job);

    res.json({ jobId });

    // Execute real FFmpeg render asynchronously and broadcast progress over SSE
    executeVideoEdit(inputPath, outputPath, editOpts, probe, (percent, stage) => {
      job.percent = percent;
      job.stage = stage;
      emitJob(job);
    })
      .then(async (result) => {
        const outProbe = await probeVideo(result.outputPath).catch(() => undefined);
        job.status = 'completed';
        job.percent = 100;
        job.stage = 'Export ready';
        job.outputFilename = outFilename;
        job.outputUrl = `/api/files/outputs/${outFilename}`;
        job.srtUrl = result.srtPath ? `/api/files/outputs/${path.basename(result.srtPath)}` : null;
        job.appliedSteps = result.appliedSteps;
        job.probe = outProbe;
        emitJob(job);
      })
      .catch((err) => {
        job.status = 'error';
        job.stage = 'Render failed';
        job.error = err instanceof Error ? err.message : 'FFmpeg processing error';
        emitJob(job);
      });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start render' });
  }
});

app.get('/api/video/jobs/:jobId/stream', (req, res) => {
  const jobId = sanitizeId(String(req.params.jobId || ''));
  const job = videoJobs.get(jobId);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  job.listeners.add(res);
  emitJob(job);

  req.on('close', () => {
    job.listeners.delete(res);
  });
});

app.post('/api/video/merge', async (req, res) => {
  try {
    const { clips } = req.body as { clips?: Array<{ filename: string; sourceDir?: string }> };
    if (!Array.isArray(clips) || clips.length < 2) {
      res.status(400).json({ error: 'Select at least 2 videos to merge.' });
      return;
    }
    const paths: string[] = [];
    for (const c of clips.slice(0, 6)) {
      const p = locateVideoFile(c.filename, c.sourceDir);
      if (p) paths.push(p);
    }
    if (paths.length < 2) {
      res.status(404).json({ error: 'Could not locate at least 2 clips on the server.' });
      return;
    }
    const outFilename = `merged-${Date.now()}.mp4`;
    const outPath = path.join(OUTPUTS_DIR, outFilename);
    await mergeVideos(paths, outPath);
    const probe = await probeVideo(outPath);
    res.json({
      filename: outFilename,
      videoUrl: `/api/files/outputs/${outFilename}`,
      probe,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Merge failed' });
  }
});

// --- REAL IMAGE STUDIO ROUTES (Sharp + Gemini Vision/Gen) ---
app.post('/api/image/upload', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No image uploaded.' });
      return;
    }
    const meta = await inspectImage(req.file.path);
    res.json({
      filename: req.file.filename,
      originalName: req.file.originalname,
      imageUrl: `/api/files/uploads/${req.file.filename}`,
      meta,
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image inspection failed' });
  }
});

app.post('/api/image/sample', async (_req, res) => {
  try {
    const outPath = await generateSampleCanvasImage();
    const filename = path.basename(outPath);
    const meta = await inspectImage(outPath);
    res.json({
      filename,
      originalName: 'studio-sample-subject.png',
      sourceDir: 'outputs',
      imageUrl: `/api/files/outputs/${filename}`,
      meta,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Sample image creation failed' });
  }
});

app.post('/api/image/edit', async (req, res) => {
  try {
    const { filename, sourceDir, options } = req.body as {
      filename?: string;
      sourceDir?: string;
      options?: ImageEditOptions;
    };
    const inputPath = locateVideoFile(String(filename || ''), sourceDir);
    if (!inputPath) {
      res.status(404).json({ error: 'Image file not found on server.' });
      return;
    }
    const result = await processImageEdit(inputPath, options || {});
    const outFilename = path.basename(result.outPath);
    res.json({
      filename: outFilename,
      imageUrl: `/api/files/outputs/${outFilename}`,
      width: result.width,
      height: result.height,
      format: result.format,
      appliedSteps: result.appliedSteps,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Image processing failed' });
  }
});

app.post('/api/image/thumbnail', async (req, res) => {
  try {
    const { headline, subtitle, badgeText, accentColor, bgColor, baseFilename, sourceDir } = req.body;
    const baseImagePath = baseFilename ? locateVideoFile(String(baseFilename), sourceDir) ?? undefined : undefined;
    const outPath = await createThumbnailComposite({
      headline: String(headline || 'VIP FAHIM AI STUDIO'),
      subtitle: subtitle ? String(subtitle) : undefined,
      badgeText: badgeText ? String(badgeText) : undefined,
      accentColor: accentColor ? String(accentColor) : undefined,
      bgColor: bgColor ? String(bgColor) : undefined,
      baseImagePath,
    });
    const outFilename = path.basename(outPath);
    res.json({
      filename: outFilename,
      imageUrl: `/api/files/outputs/${outFilename}`,
      width: 1280,
      height: 720,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Thumbnail creation failed' });
  }
});

app.post('/api/image/analyze', async (req, res) => {
  try {
    const { filename, sourceDir, prompt, provider, model } = req.body;
    const imgPath = locateVideoFile(String(filename || ''), sourceDir);
    if (!imgPath) {
      res.status(404).json({ error: 'Image file not found.' });
      return;
    }
    const ext = path.extname(imgPath).toLowerCase();
    const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
    const data = fs.readFileSync(imgPath).toString('base64');

    const result = await generateTextUnified({
      provider: parseProvider(provider),
      model,
      messages: [
        {
          role: 'user',
          text: String(prompt || 'Describe this image in detail, including subject, lighting, colors, composition, and suggested editing improvements.'),
          attachments: [{ type: 'image', mimeType, data }],
        },
      ],
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Image analysis failed' });
  }
});

app.post('/api/image/ai-generate', async (req, res) => {
  try {
    const { prompt, aspectRatio, model } = req.body;
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    const img = await generateImageGemini({ prompt: prompt.trim(), aspectRatio, model });
    const ext = img.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const outFilename = `ai-img-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(OUTPUTS_DIR, outFilename), Buffer.from(img.base64, 'base64'));
    res.json({
      filename: outFilename,
      imageUrl: `/api/files/outputs/${outFilename}`,
      model: img.model,
      mimeType: img.mimeType,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI image generation failed' });
  }
});

app.post('/api/image/ai-edit', async (req, res) => {
  try {
    const { filename, sourceDir, prompt } = req.body;
    const imgPath = locateVideoFile(String(filename || ''), sourceDir);
    if (!imgPath || !prompt) {
      res.status(400).json({ error: 'Source image and editing prompt are required.' });
      return;
    }
    const ext = path.extname(imgPath).toLowerCase();
    const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
    const img = await editImageGemini({
      base64: fs.readFileSync(imgPath).toString('base64'),
      mimeType,
      prompt: String(prompt),
    });
    const outExt = img.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const outFilename = `ai-edit-${Date.now()}.${outExt}`;
    fs.writeFileSync(path.join(OUTPUTS_DIR, outFilename), Buffer.from(img.base64, 'base64'));
    res.json({
      filename: outFilename,
      imageUrl: `/api/files/outputs/${outFilename}`,
      model: img.model,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI image edit failed' });
  }
});

// --- VOICE & AUDIO ROUTES ---
app.post('/api/voice/tts', async (req, res) => {
  try {
    const { text, voice, language, style } = req.body;
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const audio = await generateSpeechGemini({
      text: text.slice(0, 2500),
      voice: voice ? String(voice) : 'Kore',
      language: language === 'bn-BD' ? 'bn-BD' : 'en-US',
      style: style ? String(style) : undefined,
    });
    res.json(audio);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Text-to-speech failed' });
  }
});

app.post('/api/voice/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No audio recording received.' });
      return;
    }
    const buf = fs.readFileSync(req.file.path);
    const mimeType = req.file.mimetype && req.file.mimetype.startsWith('audio/')
      ? req.file.mimetype
      : 'audio/webm';
    const result = await transcribeAudioGemini({
      base64: buf.toString('base64'),
      mimeType,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed' });
  } finally {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
  }
});

app.post('/api/audio/synthesize', async (req, res) => {
  try {
    const style = ['ambient', 'lofi', 'synthwave', 'cinematic'].includes(req.body?.style)
      ? req.body.style
      : 'ambient';
    const durationSec = Number(req.body?.durationSec || 12);
    const outFilename = `synth-${style}-${Date.now()}.mp3`;
    const outPath = path.join(OUTPUTS_DIR, outFilename);
    await synthesizeAudioTone(outPath, { style, durationSec });
    res.json({
      filename: outFilename,
      audioUrl: `/api/files/outputs/${outFilename}`,
      style,
      durationSec: Math.max(3, Math.min(45, durationSec)),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Audio synthesis failed' });
  }
});

app.post('/api/audio/ai-music', async (req, res) => {
  try {
    const { prompt, model } = req.body;
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Music prompt is required.' });
      return;
    }
    const music = await generateMusicGemini({
      prompt: prompt.trim(),
      model: model === 'lyria-4' ? 'lyria-4' : 'lyria-3-clip-preview',
    });
    const ext = music.mimeType.includes('wav') ? 'wav' : 'mp3';
    const outFilename = `lyria-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(OUTPUTS_DIR, outFilename), music.buffer);
    res.json({
      filename: outFilename,
      audioUrl: `/api/files/outputs/${outFilename}`,
      model: music.model,
      lyrics: music.lyrics,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI music generation failed' });
  }
});

// --- AI CODING STUDIO & PROJECT BUILDER ---
app.post('/api/code/generate', async (req, res) => {
  try {
    const { prompt, mode, provider, model } = req.body;
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Project description is required.' });
      return;
    }

    const schema = {
      type: 'object',
      properties: {
        projectName: { type: 'string' },
        summary: { type: 'string' },
        previewHtml: { type: 'string' },
        files: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              language: { type: 'string' },
              content: { type: 'string' },
            },
            required: ['path', 'language', 'content'],
          },
        },
      },
      required: ['projectName', 'summary', 'files', 'previewHtml'],
    };

    const result = await generateTextUnified({
      provider: parseProvider(provider),
      model,
      jsonSchema: schema,
      systemInstruction:
        'You are a principal full-stack software architect for VIP FAHIM AI STUDIO. Generate complete, clean, production-ready multi-file projects matching the requested mode (website, react, nextjs, python, fastapi, android, debug, explain). Always include a self-contained single-file HTML/CSS/JS live preview inside "previewHtml" so users can visually preview the app/UI immediately. Never use placeholders or TODO stubs.',
      messages: [
        {
          role: 'user',
          text: `Mode: ${mode || 'website'}\nRequest: ${prompt.trim()}`,
        },
      ],
    });

    const parsed = JSON.parse(result.text);
    res.json({ ...parsed, provider: result.provider, model: result.model });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Code generation failed' });
  }
});

// --- PRESENTATION MAKER ---
app.post('/api/slides/generate', async (req, res) => {
  try {
    const { topic, slideCount, language, provider, model } = req.body;
    if (!topic || typeof topic !== 'string') {
      res.status(400).json({ error: 'Presentation topic is required.' });
      return;
    }
    const count = Math.max(3, Math.min(10, Number(slideCount || 6)));
    const schema = {
      type: 'object',
      properties: {
        deckTitle: { type: 'string' },
        subtitle: { type: 'string' },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              kicker: { type: 'string' },
              bullets: { type: 'array', items: { type: 'string' } },
              speakerNotes: { type: 'string' },
            },
            required: ['title', 'bullets'],
          },
        },
      },
      required: ['deckTitle', 'subtitle', 'slides'],
    };

    const result = await generateTextUnified({
      provider: parseProvider(provider),
      model,
      jsonSchema: schema,
      systemInstruction: `Create a polished, executive-ready ${count}-slide presentation deck in ${language === 'bn' ? 'Bengali' : 'English'}. Concise impactful bullets, strong narrative flow, and helpful speaker notes.`,
      messages: [{ role: 'user', text: topic.trim() }],
    });

    res.json(JSON.parse(result.text));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Presentation generation failed' });
  }
});

// Error handler (catches multer size/type errors cleanly)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(400).json({ error: err.message || 'Invalid request' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`〆VIP FAHIM〆 AI STUDIO server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
