import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  Download,
  FileAudio,
  Film,
  Loader2,
  Music2,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { CodeLyricComposition } from './remotion/CodeLyricComposition';
import { formatLrcTime, parseLrc } from './remotion/convert';
import { DEFAULT_CONFIG, DEFAULT_LYRICS } from './remotion/presets';
import type { StudioConfig } from './remotion/types';
import {
  AutoLyricsPanel,
  type AutoLyricsSettings,
  type ServerCapabilities,
  type TranscribeStatus,
} from './components/AutoLyricsPanel';
import { ControlsPanel } from './components/ControlsPanel';
import { TapSyncPanel } from './components/TapSyncPanel';

const AUTO_SETTINGS_STORAGE_KEY = 'code-lyric-studio:auto-settings';

const DEFAULT_AUTO_SETTINGS: AutoLyricsSettings = {
  provider: 'local',
  model: 'small',
  language: 'auto',
  prompt: '',
  apiKey: '',
};

function loadInitialAutoSettings(): AutoLyricsSettings {
  try {
    const raw = window.localStorage.getItem(AUTO_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_SETTINGS;
    return { ...DEFAULT_AUTO_SETTINGS, ...(JSON.parse(raw) as Partial<AutoLyricsSettings>) };
  } catch {
    return DEFAULT_AUTO_SETTINGS;
  }
}

interface RenderStatus {
  id: string;
  status: 'transcribing' | 'bundling' | 'rendering' | 'done' | 'error';
  progress: number;
  stage: string;
  lrc?: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
  error?: string;
}

export const App: React.FC = () => {
  const [config, setConfig] = useState<StudioConfig>(DEFAULT_CONFIG);
  const [lyricsRaw, setLyricsRaw] = useState<string>(DEFAULT_LYRICS);
  const [lyricTab, setLyricTab] = useState<'lrc' | 'auto' | 'tapsync'>('lrc');
  const [audioFilename, setAudioFilename] = useState<string | null>(null);
  const [audioOriginalName, setAudioOriginalName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [renderJob, setRenderJob] = useState<RenderStatus | null>(null);
  const [transcribeJob, setTranscribeJob] = useState<TranscribeStatus | null>(null);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [autoSettings, setAutoSettings] = useState<AutoLyricsSettings>(loadInitialAutoSettings);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const playerRef = useRef<PlayerRef | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingAutoRenderRef = useRef(false);

  const parsedLines = useMemo(() => parseLrc(lyricsRaw), [lyricsRaw]);
  const durationInFrames = Math.max(30, Math.round(config.durationSeconds * config.fps));

  useEffect(() => {
    fetch('/api/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerCapabilities | null) => {
        if (data) setCapabilities(data);
      })
      .catch(() => {
        // ignore capabilities fetch error
      });
  }, []);

  const updateAutoSettings = (next: AutoLyricsSettings) => {
    setAutoSettings(next);
    try {
      window.localStorage.setItem(AUTO_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append('audio', file);
      const res = await fetch('/api/upload-audio', { method: 'POST', body: form });
      if (!res.ok) {
        throw new Error(`Upload failed (${res.status})`);
      }
      const data = (await res.json()) as {
        filename: string;
        originalName: string;
        audioUrl: string;
        durationSeconds: number | null;
      };
      setAudioFilename(data.filename);
      setAudioOriginalName(data.originalName);
      setAudioUrl(data.audioUrl);
      let nextConfig = config;
      if (data.durationSeconds && data.durationSeconds > 1) {
        nextConfig = {
          ...config,
          durationSeconds: Math.ceil(data.durationSeconds * 2) / 2,
        };
        setConfig(nextConfig);
      }
      if (pendingAutoRenderRef.current) {
        pendingAutoRenderRef.current = false;
        await startAutoRender('full', data.filename, nextConfig);
      }
    } catch (err) {
      pendingAutoRenderRef.current = false;
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  };

  const startAutoExtract = async () => {
    if (!audioFilename) return;
    setTranscribeJob({
      id: 'starting',
      status: 'running',
      progress: 2,
      stage: 'Starting automatic lyric extraction...',
    });
    try {
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFilename,
          provider: autoSettings.provider,
          model: autoSettings.model,
          language: autoSettings.language,
          prompt: autoSettings.prompt,
          apiKey: autoSettings.apiKey,
          durationSeconds: config.durationSeconds,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to start transcription (${res.status})`);
      }
      const { jobId } = (await res.json()) as { jobId: string };
      setTranscribeJob({
        id: jobId,
        status: 'running',
        progress: 4,
        stage: 'Analyzing vocals...',
      });
    } catch (err) {
      setTranscribeJob({
        id: 'err',
        status: 'error',
        progress: 0,
        stage: 'Failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const startAutoRender = async (
    mode: 'preview' | 'full',
    overrideAudioFilename?: string,
    overrideConfig?: StudioConfig,
  ) => {
    const targetAudio = overrideAudioFilename ?? audioFilename;
    if (!targetAudio) {
      pendingAutoRenderRef.current = true;
      fileInputRef.current?.click();
      return;
    }

    setRenderJob({
      id: 'starting',
      status: 'transcribing',
      progress: 2,
      stage: 'Step 1/2: Extracting lyrics & timing from audio...',
    });
    try {
      const res = await fetch('/api/auto-render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: overrideConfig ?? config,
          audioFilename: targetAudio,
          provider: autoSettings.provider,
          model: autoSettings.model,
          language: autoSettings.language,
          prompt: autoSettings.prompt,
          apiKey: autoSettings.apiKey,
          mode,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to queue auto-render (${res.status})`);
      }
      const { jobId } = (await res.json()) as { jobId: string };
      setRenderJob({
        id: jobId,
        status: 'transcribing',
        progress: 4,
        stage: 'Step 1/2: Listening to audio vocals...',
      });
    } catch (err) {
      setRenderJob({
        id: 'err',
        status: 'error',
        progress: 0,
        stage: 'Failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const startRender = async (mode: 'preview' | 'full') => {
    setRenderJob({
      id: 'starting',
      status: 'bundling',
      progress: 2,
      stage: mode === 'preview' ? 'Starting 5s preview render...' : 'Starting full MP4 render...',
    });
    try {
      const res = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          lyricsRaw,
          audioFilename,
          mode,
        }),
      });
      if (!res.ok) {
        throw new Error(`Failed to queue render (${res.status})`);
      }
      const { jobId } = (await res.json()) as { jobId: string };
      setRenderJob({
        id: jobId,
        status: 'bundling',
        progress: 5,
        stage: 'Bundling composition...',
      });
    } catch (err) {
      setRenderJob({
        id: 'err',
        status: 'error',
        progress: 0,
        stage: 'Failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  useEffect(() => {
    if (!transcribeJob || transcribeJob.status !== 'running' || transcribeJob.id === 'starting') {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/transcribe-status/${transcribeJob.id}`);
        if (!res.ok) return;
        const status = (await res.json()) as TranscribeStatus;
        setTranscribeJob(status);
        if (status.status === 'done' && status.lrc) {
          setLyricsRaw(status.lrc);
        }
      } catch {
        // Retry next tick
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [transcribeJob]);

  useEffect(() => {
    if (!renderJob || renderJob.status === 'done' || renderJob.status === 'error') return;
    if (renderJob.id === 'starting') return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/render-status/${renderJob.id}`);
        if (!res.ok) return;
        const status = (await res.json()) as RenderStatus;
        setRenderJob(status);
        if (status.lrc) {
          setLyricsRaw((prev) => (prev === status.lrc ? prev : status.lrc!));
        }
      } catch {
        // Retry next tick
      }
    }, 900);

    return () => window.clearInterval(timer);
  }, [renderJob]);

  const seekSeconds = (sec: number) => {
    const frame = Math.max(0, Math.min(durationInFrames - 1, Math.round(sec * config.fps)));
    playerRef.current?.seekTo(frame);
  };

  const exportPresetJson = () => {
    const payload = JSON.stringify({ config, lyricsRaw }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.editorChrome.primaryTab.replace(/\.[^.]+$/, '')}_project.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isRendering =
    renderJob?.status === 'transcribing' ||
    renderJob?.status === 'bundling' ||
    renderJob?.status === 'rendering';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      {/* Top Studio Header */}
      <header
        style={{
          height: 58,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 20px',
          borderBottom: '1px solid var(--border)',
          background: 'rgba(12, 14, 22, 0.92)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              width: 11,
              height: 11,
              borderRadius: 999,
              background: '#ff2d55',
              boxShadow: '0 0 14px #ff2d55',
            }}
          />
          <span style={{ fontWeight: 800, fontSize: 15.5, letterSpacing: '-0.02em' }}>
            Code Lyric Studio
          </span>
          <span
            style={{
              fontSize: 11.5,
              padding: '3px 9px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.06)',
              color: 'var(--muted)',
            }}
          >
            {config.width}×{config.height} • {config.fps}fps • {config.durationSeconds}s
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              setConfig(DEFAULT_CONFIG);
              setLyricsRaw(DEFAULT_LYRICS);
            }}
            style={secondaryBtnStyle}
            title="Reset settings & sample lyrics"
          >
            <RotateCcw size={14} /> Reset
          </button>

          <button type="button" onClick={exportPresetJson} style={secondaryBtnStyle}>
            Save Preset JSON
          </button>

          <button
            type="button"
            onClick={() => startAutoRender('full')}
            disabled={isRendering || transcribeJob?.status === 'running'}
            title="Ekstrak lirik otomatis dari lagu lalu langsung render MP4"
            style={{
              ...secondaryBtnStyle,
              border: '1px solid rgba(110, 200, 255, 0.45)',
              background: 'rgba(110, 200, 255, 0.14)',
              color: '#bce8ff',
              cursor: isRendering ? 'wait' : 'pointer',
            }}
          >
            <Wand2 size={14} /> Render dari Lagu Saja
          </button>

          <button
            type="button"
            onClick={() => startRender('preview')}
            disabled={isRendering}
            style={secondaryBtnStyle}
          >
            <Film size={14} /> 5s Preview
          </button>

          <button
            type="button"
            onClick={() => startRender('full')}
            disabled={isRendering}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 16px',
              borderRadius: 9,
              border: '1px solid rgba(255, 45, 85, 0.6)',
              background: 'linear-gradient(135deg, #ff2d55, #d63cff)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13,
              cursor: isRendering ? 'wait' : 'pointer',
              opacity: isRendering ? 0.7 : 1,
            }}
          >
            {isRendering ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            Export MP4
          </button>
        </div>
      </header>

      {/* Main 3-Column Studio */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '400px 1fr 350px',
          minHeight: 0,
        }}
      >
        {/* Left: Audio & Lyrics */}
        <aside style={panelColumnStyle}>
          <div style={cardStyle}>
            <div style={sectionHeaderStyle}>
              <Music2 size={15} color="#ff7eb6" />
              <span>Audio Track</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleUploadFile(f);
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleUploadFile(f);
              }}
              style={{
                width: '100%',
                padding: '14px 12px',
                borderRadius: 10,
                border: '1px dashed rgba(255, 126, 182, 0.4)',
                background: 'rgba(255, 126, 182, 0.05)',
                color: 'var(--text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              {uploading ? (
                <>
                  <Loader2 size={16} /> Uploading & probing duration...
                </>
              ) : audioOriginalName ? (
                <>
                  <FileAudio size={16} color="#3ddc97" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {audioOriginalName} ({config.durationSeconds}s)
                  </span>
                </>
              ) : (
                <>
                  <Upload size={16} color="#ff7eb6" />
                  <span>Drop MP3 / M4A / WAV here or click to upload</span>
                </>
              )}
            </button>

            {uploadError && (
              <div style={{ color: '#ff6b81', fontSize: 12 }}>{uploadError}</div>
            )}

            {audioFilename && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setLyricTab('auto');
                    void startAutoExtract();
                  }}
                  disabled={isRendering || transcribeJob?.status === 'running'}
                  style={{
                    ...secondaryBtnStyle,
                    justifyContent: 'center',
                    padding: '7px 8px',
                    fontSize: 11.5,
                    border: '1px solid rgba(61, 220, 151, 0.38)',
                    background: 'rgba(61, 220, 151, 0.1)',
                    color: '#7ef5be',
                  }}
                >
                  <Wand2 size={13} /> Auto Lirik
                </button>
                <button
                  type="button"
                  onClick={() => void startAutoRender('full')}
                  disabled={isRendering || transcribeJob?.status === 'running'}
                  style={{
                    ...secondaryBtnStyle,
                    justifyContent: 'center',
                    padding: '7px 8px',
                    fontSize: 11.5,
                    border: '1px solid rgba(110, 200, 255, 0.42)',
                    background: 'rgba(110, 200, 255, 0.12)',
                    color: '#b4e4ff',
                  }}
                >
                  <Sparkles size={13} /> Auto-Render MP4
                </button>
              </div>
            )}
          </div>

          <div style={{ ...cardStyle, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Lyrics & Timing</span>
              <div
                style={{
                  display: 'inline-flex',
                  padding: 3,
                  borderRadius: 8,
                  background: '#090b12',
                  border: '1px solid var(--border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setLyricTab('lrc')}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 9px',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: lyricTab === 'lrc' ? 'rgba(110, 200, 255, 0.2)' : 'transparent',
                    color: lyricTab === 'lrc' ? '#6ec8ff' : 'var(--muted)',
                  }}
                >
                  LRC Editor
                </button>
                <button
                  type="button"
                  onClick={() => setLyricTab('auto')}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 9px',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: lyricTab === 'auto' ? 'rgba(61, 220, 151, 0.2)' : 'transparent',
                    color: lyricTab === 'auto' ? '#3ddc97' : 'var(--muted)',
                  }}
                >
                  Auto Lirik
                </button>
                <button
                  type="button"
                  onClick={() => setLyricTab('tapsync')}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 9px',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background:
                      lyricTab === 'tapsync' ? 'rgba(255, 45, 85, 0.22)' : 'transparent',
                    color: lyricTab === 'tapsync' ? '#ff7eb6' : 'var(--muted)',
                  }}
                >
                  Tap-Sync
                </button>
              </div>
            </div>

            {lyricTab === 'lrc' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
                <textarea
                  value={lyricsRaw}
                  onChange={(e) => setLyricsRaw(e.target.value)}
                  style={{
                    flex: 1,
                    minHeight: 200,
                    width: '100%',
                    resize: 'none',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: '#090b12',
                    color: '#f3f4f8',
                    padding: 10,
                    fontSize: 12,
                    lineHeight: 1.55,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                />
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  Parsed {parsedLines.length} timed lines • Click a timestamp below to jump preview:
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    maxHeight: 110,
                    overflowY: 'auto',
                  }}
                >
                  {parsedLines.map((line) => (
                    <button
                      key={line.index}
                      type="button"
                      onClick={() => seekSeconds(line.startMs / 1000)}
                      style={{
                        border: '1px solid rgba(110,200,255,0.22)',
                        background: 'rgba(110,200,255,0.08)',
                        color: '#9ad8ff',
                        borderRadius: 6,
                        padding: '3px 7px',
                        fontSize: 11,
                        fontFamily: 'monospace',
                        cursor: 'pointer',
                      }}
                    >
                      {formatLrcTime(line.startMs)}
                    </button>
                  ))}
                </div>
              </div>
            ) : lyricTab === 'auto' ? (
              <AutoLyricsPanel
                hasAudio={Boolean(audioFilename)}
                settings={autoSettings}
                onChangeSettings={updateAutoSettings}
                capabilities={capabilities}
                transcribeJob={transcribeJob}
                isRendering={isRendering}
                onAutoExtract={startAutoExtract}
                onAutoRender={(mode) => startAutoRender(mode)}
              />
            ) : (
              <TapSyncPanel
                audioUrl={audioUrl}
                lrcText={lyricsRaw}
                onApplyLrc={setLyricsRaw}
                onSeekSeconds={seekSeconds}
              />
            )}
          </div>
        </aside>

        {/* Center: Live 9:16 Remotion Player */}
        <main
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
            gap: 12,
            background:
              'radial-gradient(circle at 50% 35%, rgba(214,60,255,0.08), rgba(7,8,13,1) 70%)',
            minHeight: 0,
          }}
        >
          <div
            style={{
              height: 'min(76vh, 720px)',
              aspectRatio: '9 / 16',
              borderRadius: 22,
              overflow: 'hidden',
              border: '1px solid rgba(255,255,255,0.14)',
              boxShadow: '0 24px 70px rgba(0,0,0,0.85), 0 0 40px rgba(255,45,85,0.12)',
              background: '#000',
            }}
          >
            <Player
              ref={playerRef}
              component={CodeLyricComposition}
              inputProps={{ config, lyricsRaw, audioUrl }}
              durationInFrames={durationInFrames}
              fps={config.fps}
              compositionWidth={config.width}
              compositionHeight={config.height}
              controls
              loop
              style={{ width: '100%', height: '100%' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Quick Seek:</span>
            {[1, 5, 10, 20, 30, 45].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => seekSeconds(sec)}
                style={{
                  border: '1px solid var(--border)',
                  background: 'var(--panel)',
                  color: 'var(--text)',
                  borderRadius: 7,
                  padding: '4px 10px',
                  fontSize: 11.5,
                  cursor: 'pointer',
                }}
              >
                {sec}s
              </button>
            ))}
          </div>

          {/* Export Status Bar */}
          {renderJob && (
            <div
              style={{
                width: 'min(480px, 95%)',
                padding: '10px 14px',
                borderRadius: 12,
                background: 'var(--panel)',
                border:
                  renderJob.status === 'error'
                    ? '1px solid rgba(255,45,85,0.5)'
                    : renderJob.status === 'done'
                    ? '1px solid rgba(61,220,151,0.5)'
                    : '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 12.5,
                }}
              >
                <span>
                  {renderJob.status === 'error'
                    ? `Error: ${renderJob.error}`
                    : `${renderJob.stage}`}
                </span>
                <span style={{ fontFamily: 'monospace', color: '#ff7eb6' }}>
                  {renderJob.progress}%
                </span>
              </div>

              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.08)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${renderJob.progress}%`,
                    height: '100%',
                    background:
                      renderJob.status === 'done'
                        ? '#3ddc97'
                        : 'linear-gradient(90deg, #ff2d55, #d63cff)',
                    transition: 'width 200ms ease',
                  }}
                />
              </div>

              {renderJob.status === 'done' && renderJob.downloadUrl && (
                <a
                  href={renderJob.downloadUrl}
                  download={renderJob.filename}
                  style={{
                    marginTop: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(61, 220, 151, 0.16)',
                    border: '1px solid rgba(61, 220, 151, 0.5)',
                    color: '#76f2ba',
                    textDecoration: 'none',
                    fontWeight: 700,
                    fontSize: 12.5,
                  }}
                >
                  <Download size={15} /> Download {renderJob.filename} (
                  {((renderJob.sizeBytes ?? 0) / (1024 * 1024)).toFixed(1)} MB)
                </a>
              )}
            </div>
          )}
        </main>

        {/* Right: Visual & Behavior Controls */}
        <aside style={{ ...panelColumnStyle, borderLeft: '1px solid var(--border)', borderRight: 'none' }}>
          <div style={{ ...cardStyle, flex: 1, overflowY: 'auto' }}>
            <ControlsPanel config={config} onChange={setConfig} />
          </div>
        </aside>
      </div>
    </div>
  );
};

const panelColumnStyle: React.CSSProperties = {
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  borderRight: '1px solid var(--border)',
  background: 'rgba(10, 12, 19, 0.75)',
  minHeight: 0,
  overflowY: 'auto',
};

const cardStyle: React.CSSProperties = {
  padding: 14,
  borderRadius: 14,
  background: 'var(--panel)',
  border: '1px solid var(--border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const sectionHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  fontWeight: 700,
};

const secondaryBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 12px',
  borderRadius: 9,
  border: '1px solid var(--border)',
  background: 'var(--panel-2)',
  color: 'var(--text)',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
};
