import React, { useState } from 'react';
import { THEME_PRESETS } from '../remotion/presets';
import type { PaletteConfig, StudioConfig, ToastDefinition } from '../remotion/types';

interface ControlsPanelProps {
  config: StudioConfig;
  onChange: (next: StudioConfig) => void;
}

type SectionTab = 'theme' | 'editor' | 'typing' | 'fx';

export const ControlsPanel: React.FC<ControlsPanelProps> = ({ config, onChange }) => {
  const [tab, setTab] = useState<SectionTab>('theme');

  const updatePalette = (key: keyof PaletteConfig, val: string) => {
    onChange({
      ...config,
      palette: { ...config.palette, [key]: val },
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      ...config,
      themeId: preset.id,
      palette: { ...preset.palette },
      editorChrome: {
        ...config.editorChrome,
        primaryTab: preset.primaryTab,
        secondaryTab: preset.secondaryTab,
        breadcrumb: [...preset.breadcrumb],
      },
    });
  };

  const updateToast = (idx: number, patch: Partial<ToastDefinition>) => {
    const next = config.toasts.pills.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onChange({
      ...config,
      toasts: { ...config.toasts, pills: next },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 4,
          background: '#090b12',
          padding: 4,
          borderRadius: 10,
          border: '1px solid var(--border)',
        }}
      >
        {(
          [
            ['theme', 'Theme'],
            ['editor', 'Editor'],
            ['typing', 'Typing'],
            ['fx', 'Camera/FX'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              border: 'none',
              borderRadius: 7,
              padding: '7px 4px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === id ? 'rgba(255, 126, 182, 0.18)' : 'transparent',
              color: tab === id ? '#ff98c8' : 'var(--muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'theme' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Theme Presets</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {THEME_PRESETS.map((preset) => {
              const active = config.themeId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  style={{
                    textAlign: 'left',
                    padding: 10,
                    borderRadius: 10,
                    cursor: 'pointer',
                    border: active
                      ? '1px solid rgba(255, 126, 182, 0.65)'
                      : '1px solid var(--border)',
                    background: active ? 'rgba(255, 126, 182, 0.1)' : '#0a0c13',
                    color: 'var(--text)',
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                    {preset.name}
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[
                      preset.palette.roseRed,
                      preset.palette.petalPink,
                      preset.palette.magenta,
                      preset.palette.warmAmber,
                      preset.palette.stemGreen,
                      preset.palette.moonBlue,
                    ].map((hex, i) => (
                      <span
                        key={i}
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 999,
                          backgroundColor: hex,
                        }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Token Colors</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {(
              [
                ['roseRed', 'Strings / Error'],
                ['petalPink', 'Objects (Pink)'],
                ['magenta', 'Keywords'],
                ['warmAmber', 'Brackets / Amber'],
                ['stemGreen', 'Methods (Green)'],
                ['moonBlue', 'Methods (Blue)'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 10px',
                  borderRadius: 8,
                  background: '#0a0c13',
                  border: '1px solid var(--border)',
                  fontSize: 11.5,
                }}
              >
                <span>{label}</span>
                <input
                  type="color"
                  value={config.palette[key]}
                  onChange={(e) => updatePalette(key, e.target.value)}
                  style={{ width: 26, height: 22, border: 'none', background: 'none' }}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {tab === 'editor' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={checkboxRowStyle}>
            <span>Show Top IDE Tabs & Breadcrumb</span>
            <input
              type="checkbox"
              checked={config.editorChrome.showChrome}
              onChange={(e) =>
                onChange({
                  ...config,
                  editorChrome: { ...config.editorChrome, showChrome: e.target.checked },
                })
              }
            />
          </label>

          <FieldInput
            label="Primary Tab Filename"
            value={config.editorChrome.primaryTab}
            onChange={(val) =>
              onChange({
                ...config,
                editorChrome: { ...config.editorChrome, primaryTab: val },
              })
            }
          />
          <FieldInput
            label="Secondary Tab Filename"
            value={config.editorChrome.secondaryTab}
            onChange={(val) =>
              onChange({
                ...config,
                editorChrome: { ...config.editorChrome, secondaryTab: val },
              })
            }
          />
          <FieldInput
            label="Breadcrumb ( > separated )"
            value={config.editorChrome.breadcrumb.join(' > ')}
            onChange={(val) => {
              const parts = val.split('>').map((s) => s.trim());
              onChange({
                ...config,
                editorChrome: {
                  ...config.editorChrome,
                  breadcrumb: [parts[0] || 'src', parts[1] || 'roses.ts', parts[2] || 'fn main'],
                },
              });
            }}
          />

          <SliderRow
            label={`Active Font Size (${config.typography.activeFontSize}px)`}
            min={76}
            max={124}
            step={2}
            value={config.typography.activeFontSize}
            onChange={(v) =>
              onChange({
                ...config,
                typography: { ...config.typography, activeFontSize: v },
              })
            }
          />

          <SliderRow
            label={`Active Band Y (${config.layout.activeBandTopPx}px)`}
            min={580}
            max={920}
            step={10}
            value={config.layout.activeBandTopPx}
            onChange={(v) =>
              onChange({
                ...config,
                layout: { ...config.layout, activeBandTopPx: v },
              })
            }
          />

          <SliderRow
            label={`Duration (${config.durationSeconds}s)`}
            min={5}
            max={240}
            step={0.5}
            value={config.durationSeconds}
            onChange={(v) => onChange({ ...config, durationSeconds: v })}
          />
        </div>
      )}

      {tab === 'typing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={checkboxRowStyle}>
            <span>Preserve 100% of Lyric Words</span>
            <input
              type="checkbox"
              checked={config.typing.preserveAllWords}
              onChange={(e) =>
                onChange({
                  ...config,
                  typing: { ...config.typing, preserveAllWords: e.target.checked },
                })
              }
            />
          </label>

          <SliderRow
            label={`Min Char Delay (${config.typing.minCharMs} ms)`}
            min={25}
            max={100}
            step={5}
            value={config.typing.minCharMs}
            onChange={(v) =>
              onChange({
                ...config,
                typing: { ...config.typing, minCharMs: v },
              })
            }
          />
          <SliderRow
            label={`Max Char Delay (${config.typing.maxCharMs} ms)`}
            min={60}
            max={160}
            step={5}
            value={config.typing.maxCharMs}
            onChange={(v) =>
              onChange({
                ...config,
                typing: { ...config.typing, maxCharMs: v },
              })
            }
          />
          <SliderRow
            label={`Deliberate Typos (${config.typing.typoCount})`}
            min={0}
            max={6}
            step={1}
            value={config.typing.typoCount}
            onChange={(v) =>
              onChange({
                ...config,
                typing: { ...config.typing, typoCount: v },
              })
            }
          />
          <SliderRow
            label={`Autocomplete Popups (${config.typing.autocompleteCount})`}
            min={0}
            max={5}
            step={1}
            value={config.typing.autocompleteCount}
            onChange={(v) =>
              onChange({
                ...config,
                typing: { ...config.typing, autocompleteCount: v },
              })
            }
          />
          <SliderRow
            label={`Toast Pills Count (${config.toasts.maxCount})`}
            min={0}
            max={4}
            step={1}
            value={config.toasts.maxCount}
            onChange={(v) =>
              onChange({
                ...config,
                toasts: { ...config.toasts, maxCount: v },
              })
            }
          />

          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Toast Pill Labels</div>
          {config.toasts.pills.map((pill, idx) => (
            <div key={pill.id} style={{ display: 'flex', gap: 6 }}>
              <select
                value={pill.tone}
                onChange={(e) =>
                  updateToast(idx, { tone: e.target.value as ToastDefinition['tone'] })
                }
                style={{
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: '#0a0c13',
                  color: '#fff',
                  padding: '6px 8px',
                  fontSize: 12,
                }}
              >
                <option value="red">Red</option>
                <option value="amber">Amber</option>
                <option value="green">Green</option>
                <option value="blue">Blue</option>
              </select>
              <input
                type="text"
                value={pill.label}
                onChange={(e) => updateToast(idx, { label: e.target.value })}
                style={inputStyle}
              />
            </div>
          ))}
        </div>
      )}

      {tab === 'fx' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SliderRow
            label={`3D Perspective (${config.camera.perspectivePx}px)`}
            min={600}
            max={1500}
            step={50}
            value={config.camera.perspectivePx}
            onChange={(v) =>
              onChange({
                ...config,
                camera: { ...config.camera, perspectivePx: v },
              })
            }
          />
          <label style={checkboxRowStyle}>
            <span>Camera Shake on Error</span>
            <input
              type="checkbox"
              checked={config.camera.shakeOnError}
              onChange={(e) =>
                onChange({
                  ...config,
                  camera: { ...config.camera, shakeOnError: e.target.checked },
                })
              }
            />
          </label>
          <label style={checkboxRowStyle}>
            <span>Drifting Rose Petals</span>
            <input
              type="checkbox"
              checked={config.effects.showPetals}
              onChange={(e) =>
                onChange({
                  ...config,
                  effects: { ...config.effects, showPetals: e.target.checked },
                })
              }
            />
          </label>
          <SliderRow
            label={`Petal Count (${config.effects.petalCount})`}
            min={0}
            max={28}
            step={1}
            value={config.effects.petalCount}
            onChange={(v) =>
              onChange({
                ...config,
                effects: { ...config.effects, petalCount: v },
              })
            }
          />
          <SliderRow
            label={`Film Grain (${Math.round(config.effects.filmGrainOpacity * 100)}%)`}
            min={0}
            max={0.08}
            step={0.005}
            value={config.effects.filmGrainOpacity}
            onChange={(v) =>
              onChange({
                ...config,
                effects: { ...config.effects, filmGrainOpacity: v },
              })
            }
          />
          <SliderRow
            label={`Glitch Chromatic Split (${config.effects.chromaticGlitchPx}px)`}
            min={0}
            max={14}
            step={0.5}
            value={config.effects.chromaticGlitchPx}
            onChange={(v) =>
              onChange({
                ...config,
                effects: { ...config.effects, chromaticGlitchPx: v },
              })
            }
          />
          <SliderRow
            label={`Vignette Strength (${Math.round(config.effects.vignetteStrength * 100)}%)`}
            min={0.2}
            max={1}
            step={0.04}
            value={config.effects.vignetteStrength}
            onChange={(v) =>
              onChange({
                ...config,
                effects: { ...config.effects, vignetteStrength: v },
              })
            }
          />
        </div>
      )}
    </div>
  );
};

const FieldInput: React.FC<{
  label: string;
  value: string;
  onChange: (val: string) => void;
}> = ({ label, value, onChange }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
    <span style={{ color: 'var(--muted)' }}>{label}</span>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={inputStyle}
    />
  </label>
);

const SliderRow: React.FC<{
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}> = ({ label, min, max, step, value, onChange }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
    <span style={{ color: 'var(--muted)' }}>{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </label>
);

const checkboxRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '8px 10px',
  borderRadius: 8,
  background: '#0a0c13',
  border: '1px solid var(--border)',
  fontSize: 12.5,
  cursor: 'pointer',
};

const inputStyle: React.CSSProperties = {
  flex: 1,
  width: '100%',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: '#0a0c13',
  color: '#f3f4f8',
  padding: '7px 10px',
  fontSize: 12.5,
  fontFamily: "'JetBrains Mono', monospace",
};
