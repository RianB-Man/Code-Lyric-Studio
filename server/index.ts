import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { CompositionProps, StudioConfig } from '../src/remotion/types';
import {
  transcribeAudioToLrc,
  type TranscribeProvider,
  type WhisperModelSize,
} from './transcription';

const execFileAsync = promisify(execFile);

const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const RENDERS_DIR = path.join(ROOT_DIR, 'renders');
const PORT = Number(process.env.PORT ?? 4173);

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(RENDERS_DIR, { recursive: true });

interface RenderJob {
  id: string;
  status: 'transcribing' | 'bundling' | 'rendering' | 'done' | 'error';
  progress: number;
  stage: string;
  lrc?: string;
  lineCount?: number;
  detectedLanguage?: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
  error?: string;
}

interface TranscribeJob {
  id: string;
  status: 'running' | 'done' | 'error';
  progress: number;
  stage: string;
  lrc?: string;
  lineCount?: number;
  detectedLanguage?: string;
  providerUsed?: TranscribeProvider;
  error?: string;
}

const jobs = new Map<string, RenderJob>();
const transcribeJobs = new Map<string, TranscribeJob>();
let cachedServeUrl: string | null = null;
let bundlePromise: Promise<string> | null = null;

async function ensureBundle(): Promise<string> {
  if (cachedServeUrl) return cachedServeUrl;
  if (!bundlePromise) {
    bundlePromise = bundle({
      entryPoint: path.join(ROOT_DIR, 'src', 'remotion', 'index.ts'),
      onProgress: (pct) => {
        for (const job of jobs.values()) {
          if (job.status === 'bundling') {
            job.progress = Math.round(pct * 0.25);
            job.stage = `Bundling Remotion composition (${pct}%)`;
          }
        }
      },
    }).then((serveUrl) => {
      cachedServeUrl = serveUrl;
      return serveUrl;
    });
  }
  return bundlePromise;
}

function findFfprobeBinary(): string | null {
  const candidates = [
    path.join(ROOT_DIR, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffprobe.exe'),
    path.join(ROOT_DIR, 'node_modules', '@remotion', 'compositor-linux-x64-gnu', 'ffprobe'),
    path.join(ROOT_DIR, 'node_modules', '@remotion', 'compositor-darwin-arm64', 'ffprobe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function probeAudioDuration(filePath: string): Promise<number | null> {
  const ffprobe = findFfprobeBinary();
  if (!ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const parsed = Number(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(2)) : null;
  } catch {
    return null;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.mp3';
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    cb(null, `${Date.now()}-${base || 'audio'}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
      next();
    },
    express.static(UPLOADS_DIR),
  );
  app.get('/renders/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const fullPath = path.join(RENDERS_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Rendered file not found' });
      return;
    }
    if (req.query.download === '1') {
      res.download(fullPath, safeName);
    } else {
      res.sendFile(fullPath);
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/capabilities', (_req, res) => {
    res.json({
      localWhisperReady: fs.existsSync(path.join(ROOT_DIR, 'server', 'transcribe.py')),
      hasEnvGeminiKey: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      hasEnvOpenaiKey: Boolean(process.env.OPENAI_API_KEY),
    });
  });

  const executeRenderJob = async (
    job: RenderJob,
    params: {
      config: StudioConfig;
      lyricsRaw: string;
      audioFilename?: string | null;
      mode: 'full' | 'preview';
      progressBase?: number;
    },
  ) => {
    const base = params.progressBase ?? 0;
    const span = 100 - base;
    const scale = (localPct: number) => Math.min(99, Math.round(base + (localPct / 100) * span));

    job.status = 'bundling';
    job.progress = scale(2);
    job.stage = 'Bundling Remotion composition...';

    const serveUrl = await ensureBundle();
    const audioUrl = params.audioFilename
      ? `http://127.0.0.1:${PORT}/uploads/${encodeURIComponent(params.audioFilename)}`
      : null;

    const inputProps: CompositionProps = {
      config: params.config,
      lyricsRaw: params.lyricsRaw,
      audioUrl,
    };

    job.status = 'rendering';
    job.progress = scale(26);
    job.stage = 'Selecting composition...';

    const composition = await selectComposition({
      serveUrl,
      id: 'CodeLyricStudio',
      inputProps: inputProps as unknown as Record<string, unknown>,
    });

    const safeSlug = (params.config.editorChrome.primaryTab || 'code_lyric')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 32);
    const outFilename = `${safeSlug}_${params.mode}_${Date.now()}.mp4`;
    const outPath = path.join(RENDERS_DIR, outFilename);

    const frameRange: [number, number] | undefined =
      params.mode === 'preview'
        ? [0, Math.min(149, Math.max(0, composition.durationInFrames - 1))]
        : undefined;

    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      pixelFormat: 'yuv420p',
      outputLocation: outPath,
      inputProps: inputProps as unknown as Record<string, unknown>,
      frameRange,
      onProgress: ({ progress, renderedFrames, encodedFrames }) => {
        job.progress = scale(26 + Math.round(progress * 73));
        job.stage =
          progress < 0.92
            ? `Rendering frames (${renderedFrames})...`
            : `Encoding H.264 MP4 (${encodedFrames})...`;
      },
    });

    const stat = fs.statSync(outPath);
    job.status = 'done';
    job.progress = 100;
    job.stage = 'Export complete';
    job.filename = outFilename;
    job.downloadUrl = `/renders/${outFilename}?download=1`;
    job.sizeBytes = stat.size;
  };

  app.post('/api/upload-audio', upload.single('audio'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No audio file uploaded' });
      return;
    }
    const durationSeconds = await probeAudioDuration(req.file.path);
    res.json({
      filename: req.file.filename,
      originalName: req.file.originalname,
      audioUrl: `/uploads/${req.file.filename}`,
      durationSeconds,
    });
  });

  app.post('/api/transcribe', async (req, res) => {
    const body = req.body as {
      audioFilename?: string;
      provider?: TranscribeProvider;
      model?: WhisperModelSize;
      language?: string;
      prompt?: string;
      apiKey?: string;
      durationSeconds?: number;
    };

    if (!body?.audioFilename) {
      res.status(400).json({ error: 'Upload audio terlebih dahulu sebelum Auto Lirik.' });
      return;
    }

    const safeAudioName = path.basename(body.audioFilename);
    const audioPath = path.join(UPLOADS_DIR, safeAudioName);
    if (!fs.existsSync(audioPath)) {
      res.status(404).json({ error: 'Uploaded audio file not found on server' });
      return;
    }

    const jobId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const job: TranscribeJob = {
      id: jobId,
      status: 'running',
      progress: 2,
      stage: 'Starting automatic lyric extraction...',
    };
    transcribeJobs.set(jobId, job);

    (async () => {
      try {
        const result = await transcribeAudioToLrc(ROOT_DIR, {
          audioPath,
          provider: body.provider ?? 'local',
          model: body.model ?? 'small',
          language: body.language ?? 'auto',
          prompt: body.prompt,
          apiKey: body.apiKey,
          durationSeconds: body.durationSeconds,
          onProgress: (progress, stage) => {
            job.progress = Math.min(99, Math.max(2, progress));
            job.stage = stage;
          },
        });
        job.status = 'done';
        job.progress = 100;
        job.stage = `Extracted ${result.lineCount} timed lyric lines`;
        job.lrc = result.lrc;
        job.lineCount = result.lineCount;
        job.detectedLanguage = result.detectedLanguage;
        job.providerUsed = result.providerUsed;
      } catch (err) {
        job.status = 'error';
        job.stage = 'Transcription failed';
        job.error = err instanceof Error ? err.message : String(err);
      }
    })();

    res.json({ jobId });
  });

  app.get('/api/transcribe-status/:jobId', (req, res) => {
    const job = transcribeJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Transcription job not found' });
      return;
    }
    res.json(job);
  });

  app.post('/api/render', (req, res) => {
    const body = req.body as {
      config?: StudioConfig;
      lyricsRaw?: string;
      audioFilename?: string | null;
      mode?: 'full' | 'preview';
    };

    if (!body?.config || typeof body.lyricsRaw !== 'string') {
      res.status(400).json({ error: 'Missing config or lyricsRaw' });
      return;
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const mode = body.mode === 'preview' ? 'preview' : 'full';
    const job: RenderJob = {
      id: jobId,
      status: 'bundling',
      progress: 0,
      stage: 'Preparing Remotion bundle...',
    };
    jobs.set(jobId, job);

    (async () => {
      try {
        await executeRenderJob(job, {
          config: body.config!,
          lyricsRaw: body.lyricsRaw!,
          audioFilename: body.audioFilename,
          mode,
        });
      } catch (err) {
        job.status = 'error';
        job.stage = 'Render failed';
        job.error = err instanceof Error ? err.message : String(err);
      }
    })();

    res.json({ jobId });
  });

  app.post('/api/auto-render', (req, res) => {
    const body = req.body as {
      config?: StudioConfig;
      audioFilename?: string;
      provider?: TranscribeProvider;
      model?: WhisperModelSize;
      language?: string;
      prompt?: string;
      apiKey?: string;
      mode?: 'full' | 'preview';
    };

    if (!body?.config || !body?.audioFilename) {
      res.status(400).json({ error: 'Missing config or audioFilename for auto-render' });
      return;
    }

    const safeAudioName = path.basename(body.audioFilename);
    const audioPath = path.join(UPLOADS_DIR, safeAudioName);
    if (!fs.existsSync(audioPath)) {
      res.status(404).json({ error: 'Uploaded audio file not found on server' });
      return;
    }

    const jobId = `auto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const mode = body.mode === 'preview' ? 'preview' : 'full';
    const job: RenderJob = {
      id: jobId,
      status: 'transcribing',
      progress: 1,
      stage: 'Step 1/2: Extracting lyrics & timing from audio...',
    };
    jobs.set(jobId, job);

    (async () => {
      try {
        const tx = await transcribeAudioToLrc(ROOT_DIR, {
          audioPath,
          provider: body.provider ?? 'local',
          model: body.model ?? 'small',
          language: body.language ?? 'auto',
          prompt: body.prompt,
          apiKey: body.apiKey,
          durationSeconds: body.config?.durationSeconds,
          onProgress: (pct, stage) => {
            job.progress = Math.min(44, Math.max(2, Math.round(pct * 0.44)));
            job.stage = `Step 1/2: ${stage}`;
          },
        });
        job.lrc = tx.lrc;
        job.lineCount = tx.lineCount;
        job.detectedLanguage = tx.detectedLanguage;

        await executeRenderJob(job, {
          config: body.config!,
          lyricsRaw: tx.lrc,
          audioFilename: safeAudioName,
          mode,
          progressBase: 45,
        });
      } catch (err) {
        job.status = 'error';
        job.stage = 'Auto-render failed';
        job.error = err instanceof Error ? err.message : String(err);
      }
    })();

    res.json({ jobId });
  });

  app.get('/api/render-status/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json(job);
  });

  const isProd =
    (process.argv.includes('--prod') || process.env.NODE_ENV === 'production') &&
    fs.existsSync(path.join(ROOT_DIR, 'dist'));
  if (isProd) {
    app.use(express.static(path.join(ROOT_DIR, 'dist')));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(ROOT_DIR, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`Code Lyric Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Code Lyric Studio server:', err);
  process.exit(1);
});
