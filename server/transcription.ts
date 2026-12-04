import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { formatLrcTime } from '../src/remotion/convert';

const execFileAsync = promisify(execFile);

export type TranscribeProvider = 'local' | 'gemini' | 'openai';
export type WhisperModelSize = 'tiny' | 'base' | 'small' | 'medium';

export interface TranscribeOptions {
  audioPath: string;
  provider: TranscribeProvider;
  model?: WhisperModelSize;
  language?: string;
  prompt?: string;
  apiKey?: string;
  durationSeconds?: number | null;
  onProgress?: (progress: number, stage: string) => void;
}

export interface TranscribeResult {
  lrc: string;
  lineCount: number;
  detectedLanguage?: string;
  providerUsed: TranscribeProvider;
}

interface WordToken {
  word: string;
  start: number;
  end: number;
}

interface RawSegment {
  start: number;
  end: number;
  text: string;
  words?: WordToken[];
}

const HALLUCINATION_RE =
  /^[\s[\]()*♪♫.,!?-]*(music|instrumental|applause|laughter|silence|thanks for watching|thank you for watching|subscribe|subtitles by|captions by)[\s[\]()*♪♫.,!?-]*$/i;

export function findFfmpegBinary(rootDir: string): string | null {
  const candidates = [
    path.join(rootDir, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe'),
    path.join(rootDir, 'node_modules', '@remotion', 'compositor-linux-x64-gnu', 'ffmpeg'),
    path.join(rootDir, 'node_modules', '@remotion', 'compositor-darwin-arm64', 'ffmpeg'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp3':
      return 'audio/mpeg';
    case '.m4a':
    case '.mp4':
      return 'audio/mp4';
    case '.wav':
      return 'audio/wav';
    case '.ogg':
      return 'audio/ogg';
    case '.flac':
      return 'audio/flac';
    case '.webm':
      return 'audio/webm';
    default:
      return 'audio/mpeg';
  }
}

function cleanText(text: string): string {
  return text.replace(/[♪♫]/g, ' ').replace(/\s+/g, ' ').trim();
}

function splitWordsToLines(
  words: WordToken[],
  maxWords = 11,
  maxChars = 58,
  pauseSplitSec = 0.55,
): Array<{ startMs: number; endMs: number; text: string }> {
  const out: Array<{ startMs: number; endMs: number; text: string }> = [];
  let buf: WordToken[] = [];
  let charCount = 0;

  const flush = () => {
    if (buf.length === 0) return;
    const joined = cleanText(buf.map((w) => w.word).join(' '));
    if (joined && !HALLUCINATION_RE.test(joined)) {
      out.push({
        startMs: Math.max(0, Math.round(buf[0].start * 1000)),
        endMs: Math.max(0, Math.round(buf[buf.length - 1].end * 1000)),
        text: joined,
      });
    }
    buf = [];
    charCount = 0;
  };

  for (let idx = 0; idx < words.length; idx++) {
    const w = words[idx];
    const token = (w.word ?? '').trim();
    if (!token) continue;
    if (buf.length > 0) {
      const prev = buf[buf.length - 1];
      const gap = w.start - prev.end;
      const prevTrim = prev.word.trim();
      const endsSentence = /[.!?]$/.test(prevTrim);
      const endsClause = /[,;:]$/.test(prevTrim);
      const remaining = words.length - idx;
      let overLimits =
        buf.length >= maxWords || (charCount + token.length + 1 > maxChars && buf.length >= 4);
      if (overLimits && remaining <= 2) {
        overLimits = false;
      }
      if (
        gap >= pauseSplitSec ||
        (endsSentence && buf.length >= 3) ||
        (endsClause && buf.length >= 5 && remaining > 2) ||
        overLimits
      ) {
        flush();
      }
    }
    buf.push({ ...w, word: token });
    charCount += token.length + 1;
  }

  flush();
  return out;
}

function segmentsToLrc(segments: RawSegment[], wordsTopLevel?: WordToken[]): string {
  const lines: Array<{ startMs: number; endMs: number; text: string }> = [];

  if (wordsTopLevel && wordsTopLevel.length > 0) {
    lines.push(...splitWordsToLines(wordsTopLevel));
  } else {
    for (const seg of segments) {
      if (seg.words && seg.words.length > 0) {
        lines.push(...splitWordsToLines(seg.words));
      } else {
        const cleaned = cleanText(seg.text ?? '');
        if (cleaned && !HALLUCINATION_RE.test(cleaned)) {
          lines.push({
            startMs: Math.max(0, Math.round(seg.start * 1000)),
            endMs: Math.max(0, Math.round(seg.end * 1000)),
            text: cleaned,
          });
        }
      }
    }
  }

  const out: string[] = [];
  let prevEndMs: number | null = null;
  for (const line of lines) {
    if (prevEndMs !== null && line.startMs - prevEndMs >= 1600) {
      out.push('');
    }
    out.push(`[${formatLrcTime(line.startMs)}] ${line.text}`);
    prevEndMs = line.endMs;
  }
  return out.join('\n');
}

function countNonEmptyLrcLines(lrc: string): number {
  return lrc
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/.test(l)).length;
}

async function preprocessAudioForLocalWhisper(
  rootDir: string,
  audioPath: string,
): Promise<{ wavPath: string; cleanup: () => void }> {
  const ffmpeg = findFfmpegBinary(rootDir);
  if (!ffmpeg) {
    return { wavPath: audioPath, cleanup: () => {} };
  }
  const tmpWav = path.join(path.dirname(audioPath), `_whisper_${Date.now()}.wav`);
  try {
    await execFileAsync(ffmpeg, [
      '-y',
      '-i',
      audioPath,
      '-vn',
      '-af',
      'highpass=f=85,dynaudnorm=f=150:g=15',
      '-ar',
      '16000',
      '-ac',
      '1',
      tmpWav,
    ]);
    return {
      wavPath: tmpWav,
      cleanup: () => {
        try {
          if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
        } catch {
          // ignore cleanup failure
        }
      },
    };
  } catch {
    return { wavPath: audioPath, cleanup: () => {} };
  }
}

async function transcribeWithLocalWhisper(
  rootDir: string,
  opts: TranscribeOptions,
): Promise<TranscribeResult> {
  opts.onProgress?.(4, 'Preparing audio track (16kHz vocal normalize)...');
  const { wavPath, cleanup } = await preprocessAudioForLocalWhisper(rootDir, opts.audioPath);

  const scriptPath = path.join(rootDir, 'server', 'transcribe.py');
  const pythonBin = process.env.PYTHON_BIN || 'python';
  const args = [
    scriptPath,
    '--audio',
    wavPath,
    '--model',
    opts.model ?? 'small',
    '--language',
    opts.language || 'auto',
    '--prompt',
    opts.prompt ?? '',
    '--duration',
    String(opts.durationSeconds ?? 0),
  ];

  try {
    return await new Promise<TranscribeResult>((resolve, reject) => {
      const child = spawn(pythonBin, args, {
        cwd: rootDir,
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
          HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdoutBuf = '';
      let stderrBuf = '';
      let doneResult: TranscribeResult | null = null;

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        let nlIdx = stdoutBuf.indexOf('\n');
        while (nlIdx >= 0) {
          const line = stdoutBuf.slice(0, nlIdx).trim();
          stdoutBuf = stdoutBuf.slice(nlIdx + 1);
          nlIdx = stdoutBuf.indexOf('\n');
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as {
              event: string;
              progress?: number;
              stage?: string;
              lrc?: string;
              lineCount?: number;
              detectedLanguage?: string;
              message?: string;
            };
            if (msg.event === 'progress') {
              opts.onProgress?.(msg.progress ?? 50, msg.stage ?? 'Transcribing...');
            } else if (msg.event === 'done') {
              doneResult = {
                lrc: msg.lrc ?? '',
                lineCount: msg.lineCount ?? 0,
                detectedLanguage: msg.detectedLanguage,
                providerUsed: 'local',
              };
            } else if (msg.event === 'error') {
              reject(new Error(msg.message || 'Local transcription failed'));
            }
          } catch {
            // ignore non-JSON progress lines
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderrBuf += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        reject(new Error(`Failed to launch Python Whisper: ${err.message}`));
      });

      child.on('close', (code) => {
        if (doneResult) {
          resolve(doneResult);
          return;
        }
        reject(
          new Error(
            stderrBuf.trim() || `Local Whisper exited with code ${code ?? 'unknown'}`,
          ),
        );
      });
    });
  } finally {
    cleanup();
  }
}

async function transcribeWithGemini(opts: TranscribeOptions): Promise<TranscribeResult> {
  const apiKey = (opts.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Gemini API key is required (isi di Studio atau set env GEMINI_API_KEY).');
  }

  const stat = fs.statSync(opts.audioPath);
  const mimeType = getMimeType(opts.audioPath);

  opts.onProgress?.(18, 'Sending audio to Gemini for lyric & timing recognition...');

  let audioPart:
    | { inline_data: { mime_type: string; data: string } }
    | { file_data: { mime_type: string; file_uri: string } };

  if (stat.size <= 18 * 1024 * 1024) {
    const b64 = fs.readFileSync(opts.audioPath).toString('base64');
    audioPart = { inline_data: { mime_type: mimeType, data: b64 } };
  } else {
    opts.onProgress?.(22, 'Uploading large audio file to Gemini Files API...');
    const bytes = fs.readFileSync(opts.audioPath);
    const uploadRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'X-Goog-Upload-Protocol': 'raw',
          'X-Goog-Upload-Command': 'upload, finalize',
          'Content-Type': mimeType,
        },
        body: bytes,
      },
    );
    if (!uploadRes.ok) {
      throw new Error(`Gemini file upload failed (${uploadRes.status}): ${await uploadRes.text()}`);
    }
    const uploaded = (await uploadRes.json()) as { file?: { uri?: string; mimeType?: string } };
    if (!uploaded.file?.uri) {
      throw new Error('Gemini file upload succeeded without file URI');
    }
    audioPart = {
      file_data: { mime_type: uploaded.file.mimeType || mimeType, file_uri: uploaded.file.uri },
    };
  }

  opts.onProgress?.(52, 'Gemini is transcribing vocals and syncing LRC timestamps...');

  const languageNote =
    opts.language && opts.language !== 'auto'
      ? `Primary vocal language: ${opts.language}.`
      : 'Detect the sung language automatically.';
  const hintNote = opts.prompt?.trim()
    ? `Additional user hint / context: ${opts.prompt.trim()}`
    : '';

  const instruction = [
    'Listen carefully to the attached audio track and transcribe every sung lyric phrase with accurate timestamps.',
    languageNote,
    hintNote,
    'Format requirements:',
    '- Return JSON matching {"lrc": string, "detectedLanguage": string}.',
    '- Each lyric line in "lrc" MUST start with [mm:ss.t] (one tenth of a second precision), e.g. [00:12.4] hold the door a little longer.',
    '- Keep each line concise (around 4 to 9 words) so it fits a vertical kinetic lyric video.',
    '- Insert a blank line between distinct musical stanzas/sections.',
    '- Do NOT transcribe pure instrumental sections or add commentary.',
  ]
    .filter(Boolean)
    .join('\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [audioPart, { text: instruction }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`Gemini API failed (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  let lrc = '';
  let detectedLanguage: string | undefined;

  try {
    const parsed = JSON.parse(rawText) as { lrc?: string; detectedLanguage?: string };
    lrc = (parsed.lrc ?? '').trim();
    detectedLanguage = parsed.detectedLanguage;
  } catch {
    lrc = rawText.trim();
  }

  const lineCount = countNonEmptyLrcLines(lrc);
  if (!lrc || lineCount === 0) {
    throw new Error('Gemini returned empty or unparseable LRC lyrics.');
  }

  opts.onProgress?.(100, `Extracted ${lineCount} timed lyric lines with Gemini.`);
  return { lrc, lineCount, detectedLanguage, providerUsed: 'gemini' };
}

async function transcribeWithOpenAI(opts: TranscribeOptions): Promise<TranscribeResult> {
  const apiKey = (opts.apiKey || process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('OpenAI API key is required (isi di Studio atau set env OPENAI_API_KEY).');
  }

  opts.onProgress?.(20, 'Uploading audio to OpenAI Whisper API...');
  const bytes = fs.readFileSync(opts.audioPath);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: getMimeType(opts.audioPath) }), path.basename(opts.audioPath));
  form.append('model', 'whisper-1');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  if (opts.language && opts.language !== 'auto') {
    form.append('language', opts.language);
  }
  if (opts.prompt?.trim()) {
    form.append('prompt', opts.prompt.trim());
  }

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`OpenAI API failed (${res.status}): ${await res.text()}`);
  }

  opts.onProgress?.(78, 'Formatting word-level timestamps into LRC...');
  const data = (await res.json()) as {
    language?: string;
    segments?: RawSegment[];
    words?: WordToken[];
  };

  const lrc = segmentsToLrc(data.segments ?? [], data.words);
  const lineCount = countNonEmptyLrcLines(lrc);
  if (!lrc || lineCount === 0) {
    throw new Error('OpenAI Whisper detected no sung lyrics in this audio.');
  }

  opts.onProgress?.(100, `Extracted ${lineCount} timed lyric lines with OpenAI.`);
  return {
    lrc,
    lineCount,
    detectedLanguage: data.language,
    providerUsed: 'openai',
  };
}

export async function transcribeAudioToLrc(
  rootDir: string,
  opts: TranscribeOptions,
): Promise<TranscribeResult> {
  if (opts.provider === 'gemini') {
    return transcribeWithGemini(opts);
  }
  if (opts.provider === 'openai') {
    return transcribeWithOpenAI(opts);
  }
  return transcribeWithLocalWhisper(rootDir, opts);
}
