import React from 'react';
import { AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import { interpolate } from 'remotion';
import type { PaletteConfig, ToastDefinition } from '../types';

interface ToastPillProps {
  pill: ToastDefinition;
  elapsedMs: number;
  durationMs: number;
  topPx: number;
  palette: PaletteConfig;
}

export const ToastPill: React.FC<ToastPillProps> = ({
  pill,
  elapsedMs,
  durationMs,
  topPx,
  palette,
}) => {
  if (elapsedMs < 0 || elapsedMs > durationMs) {
    return null;
  }

  const opacity = interpolate(
    elapsedMs,
    [0, 220, Math.max(240, durationMs - 340), durationMs],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  const translateY = interpolate(elapsedMs, [0, 240], [16, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const toneColorMap: Record<ToastDefinition['tone'], string> = {
    red: palette.roseRed,
    amber: palette.warmAmber,
    green: palette.stemGreen,
    blue: palette.moonBlue,
  };
  const color = toneColorMap[pill.tone];

  const IconComponent =
    pill.icon === 'alert'
      ? AlertTriangle
      : pill.icon === 'check'
      ? CheckCircle2
      : pill.icon === 'sparkles'
      ? Sparkles
      : Info;

  return (
    <div
      style={{
        position: 'absolute',
        top: topPx,
        right: 42,
        opacity,
        transform: `translateY(${translateY}px)`,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 14,
        padding: '12px 24px',
        borderRadius: 999,
        backgroundColor: 'rgba(8, 8, 13, 0.94)',
        backdropFilter: 'blur(10px)',
        border: `1.5px solid ${color}88`,
        boxShadow: `0 10px 30px rgba(0,0,0,0.85), 0 0 22px ${color}44`,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        zIndex: 35,
      }}
    >
      <IconComponent
        size={26}
        strokeWidth={2.4}
        style={{
          color,
          filter: `drop-shadow(0 0 8px ${color})`,
        }}
      />
      <span
        style={{
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: '0.02em',
          color: '#f8f8ff',
          textShadow: `0 0 12px ${color}66`,
        }}
      >
        {pill.label}
      </span>
    </div>
  );
};
