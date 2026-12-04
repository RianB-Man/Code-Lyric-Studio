import React from 'react';
import { Cpu, KeyRound, Loader2, Sparkles, Wand2 } from 'lucide-react';

export type AutoProvider = 'local' | 'gemini' | 'openai';
export type WhisperModel = 'tiny' | 'base' | 'small' | 'medium';

export interface AutoLyricsSettings {
  provider: AutoProvider;
  model: WhisperModel;
  language: string;
  prompt: string;
  apiKey: string;
}

export interface TranscribeStatus {
  id: string;
  status: 'running' | 'done' | 'error';
  progress: number;
  stage: string;
  lrc?: string;
  lineCount?: number;
  detectedLanguage?: string;
  error?: string;
}

export interface ServerCapabilities {
  localWhisperReady: boolean;
  hasEnvGeminiKey: boolean;
  hasEnvOpenaiKey: boolean;
}

interface AutoLyricsPanelProps {
  hasAudio: boolean;
  settings: AutoLyricsSettings;
  onChangeSettings: (next: AutoLyricsSettings) => void;
  capabilities: ServerCapabilities | null;
  transcribeJob: TranscribeStatus | null;
  isRendering: boolean;
  onAutoExtract: () => void;
  onAutoRender: (mode: 'preview' | 'full') => void;
}

const PROVIDER_OPTIONS: Array<{
  id: AutoProvider;
  label: string;
  badge: string;
}> = [
  { id: 'local', label: 'Offline Whisper', badge: 'Gratis' },
  { id: 'gemini', label: 'Gemini 2.5', badge: 'API Key' },
  { id: 'openai', label: 'OpenAI', badge: 'API Key' },
];

export const AutoLyricsPanel: React.FC<AutoLyricsPanelProps> = ({
  hasAudio,
  settings,
  onChangeSettings,
  capabilities,
  transcribeJob,
  isRendering,
  onAutoExtract,
  onAutoRender,
}) => {
  const isTranscribing = transcribeJob?.status === 'running';
  const busy = isTranscribing || isRendering;

  const envKeyDetected =
    (settings.provider === 'gemini' && capabilities?.hasEnvGeminiKey) ||
    (settings.provider === 'openai' && capabilities?.hasEnvOpenaiKey);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
        Ekstrak lirik + timestamp LRC otomatis langsung dari file lagu tanpa mengetik manual.
      </div>

      {/* Engine selector */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={labelStyle}>Engine Transkripsi</span>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
          }}
        >
          {PROVIDER_OPTIONS.map((opt) => {
            const active = settings.provider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSettings({ ...settings, provider: opt.id })}
                style={{
                  border: active
                    ? '1px solid rgba(110, 200, 255, 0.7)'
                    : '1px solid var(--border)',
                  background: active ? 'rgba(110, 200, 255, 0.14)' : '#090b12',
                  color: active ? '#e6f5ff' : 'var(--muted)',
                  borderRadius: 9,
                  padding: '8px 6px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 700 }}>{opt.label}</span>
                <span
                  style={{
                    fontSize: 10,
                    color: opt.id === 'local' ? '#3ddc97' : '#ffb347',
                  }}
                >
                  {opt.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Model / API key row */}
      {settings.provider === 'local' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>
              <Cpu size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              Model Whisper
            </span>
            <select
              value={settings.model}
              onChange={(e) =>
                onChangeSettings({ ...settings, model: e.target.value as WhisperModel })
              }
              style={inputStyle}
            >
              <option value="small">small (Akurat • ~240MB)</option>
              <option value="base">base (Cepat • ~75MB)</option>
              <option value="tiny">tiny (Tercepat • ~40MB)</option>
              <option value="medium">medium (Berat • ~770MB)</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>Bahasa Vokal</span>
            <select
              value={settings.language}
              onChange={(e) => onChangeSettings({ ...settings, language: e.target.value })}
              style={inputStyle}
            >
              <option value="auto">Auto Detect</option>
              <option value="en">English (en)</option>
              <option value="id">Indonesia (id)</option>
              <option value="ja">Japanese (ja)</option>
              <option value="ko">Korean (ko)</option>
            </select>
          </label>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>
              <KeyRound size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              {settings.provider === 'gemini' ? 'Gemini API Key' : 'OpenAI API Key'}
              {envKeyDetected ? ' (Env key terdeteksi, opsional)' : ''}
            </span>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => onChangeSettings({ ...settings, apiKey: e.target.value })}
              placeholder={
                envKeyDetected
                  ? 'Kosongkan untuk pakai env key server'
                  : settings.provider === 'gemini'
                    ? 'AIza...'
                    : 'sk-...'
              }
              style={inputStyle}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>Bahasa Vokal</span>
            <select
              value={settings.language}
              onChange={(e) => onChangeSettings({ ...settings, language: e.target.value })}
              style={inputStyle}
            >
              <option value="auto">Auto Detect</option>
              <option value="en">English (en)</option>
              <option value="id">Indonesia (id)</option>
              <option value="ja">Japanese (ja)</option>
              <option value="ko">Korean (ko)</option>
            </select>
          </label>
        </div>
      )}

      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={labelStyle}>Hint Lagu / Konteks (Opsional)</span>
        <input
          type="text"
          value={settings.prompt}
          onChange={(e) => onChangeSettings({ ...settings, prompt: e.target.value })}
          placeholder="Mis. judul lagu atau genre agar ejaan lebih tepat"
          style={inputStyle}
        />
      </label>

      {!hasAudio && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(255, 179, 71, 0.08)',
            border: '1px solid rgba(255, 179, 71, 0.28)',
            color: '#ffd089',
            fontSize: 11.5,
          }}
        >
          Upload file audio terlebih dahulu di kotak Audio Track di atas.
        </div>
      )}

      {/* Action Buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
        <button
          type="button"
          onClick={onAutoExtract}
          disabled={!hasAudio || busy}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(110, 200, 255, 0.5)',
            background: 'rgba(110, 200, 255, 0.14)',
            color: '#d9f2ff',
            fontWeight: 700,
            fontSize: 12.5,
            cursor: !hasAudio || busy ? 'not-allowed' : 'pointer',
            opacity: !hasAudio || busy ? 0.5 : 1,
          }}
        >
          {isTranscribing ? <Loader2 size={15} className="spin" /> : <Wand2 size={15} />}
          Auto Lirik dari Lagu (Isi LRC & Preview)
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            onClick={() => onAutoRender('preview')}
            disabled={!hasAudio || busy}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--panel-2)',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: 12,
              cursor: !hasAudio || busy ? 'not-allowed' : 'pointer',
              opacity: !hasAudio || busy ? 0.5 : 1,
            }}
          >
            1-Click Preview (5s)
          </button>

          <button
            type="button"
            onClick={() => onAutoRender('full')}
            disabled={!hasAudio || busy}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255, 45, 85, 0.6)',
              background: 'linear-gradient(135deg, #ff2d55, #d63cff)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 12,
              cursor: !hasAudio || busy ? 'not-allowed' : 'pointer',
              opacity: !hasAudio || busy ? 0.5 : 1,
            }}
          >
            <Sparkles size={14} /> 1-Click Render MP4
          </button>
        </div>
      </div>

      {/* Live transcription progress */}
      {transcribeJob && (
        <div
          style={{
            padding: '9px 11px',
            borderRadius: 10,
            background: '#090b12',
            border:
              transcribeJob.status === 'error'
                ? '1px solid rgba(255, 45, 85, 0.5)'
                : transcribeJob.status === 'done'
                  ? '1px solid rgba(61, 220, 151, 0.45)'
                  : '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            fontSize: 11.5,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: transcribeJob.status === 'error' ? '#ff7a92' : '#e3e8f6' }}>
              {transcribeJob.status === 'error' ? transcribeJob.error : transcribeJob.stage}
            </span>
            <span style={{ fontFamily: 'monospace', color: '#6ec8ff' }}>
              {transcribeJob.progress}%
            </span>
          </div>
          <div
            style={{
              height: 5,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${transcribeJob.progress}%`,
                height: '100%',
                background:
                  transcribeJob.status === 'done'
                    ? '#3ddc97'
                    : 'linear-gradient(90deg, #6ec8ff, #d63cff)',
                transition: 'width 200ms ease',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--muted)',
  fontWeight: 600,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: '#090b12',
  color: '#f3f4f8',
  padding: '7px 9px',
  fontSize: 12,
  outline: 'none',
};
