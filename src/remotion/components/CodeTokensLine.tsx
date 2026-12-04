import React from 'react';
import type { RenderedChar } from '../convert';

interface CodeTokensLineProps {
  chars: RenderedChar[];
  fontSize: number;
  lineHeight: number;
  errorColor: string;
  errorRange?: [number, number] | null;
  showCursor?: boolean;
  cursorColor?: string;
  cursorOpacity?: number;
  glowMultiplier?: number;
  tintOverrideColor?: string;
}

export const CodeTokensLine: React.FC<CodeTokensLineProps> = ({
  chars,
  fontSize,
  lineHeight,
  errorColor,
  errorRange = null,
  showCursor = false,
  cursorColor = '#ff7eb6',
  cursorOpacity = 1,
  glowMultiplier = 1,
  tintOverrideColor,
}) => {
  const errStart = errorRange ? errorRange[0] : -1;
  const errEnd = errorRange ? errorRange[1] : -1;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        whiteSpace: 'pre',
        fontSize,
        fontWeight: 700,
        lineHeight,
        letterSpacing: '0em',
        position: 'relative',
      }}
    >
      {chars.map((item, idx) => {
        const isInError = Boolean(item.isError) || (idx >= errStart && idx < errEnd);
        const color = tintOverrideColor ?? (isInError ? errorColor : item.color);
        const shadow =
          glowMultiplier > 0
            ? `0 0 ${Math.round(9 * glowMultiplier)}px ${color}cc, 0 0 ${Math.round(
                24 * glowMultiplier,
              )}px ${color}66, 0 0 ${Math.round(52 * glowMultiplier)}px ${color}28`
            : undefined;

        return (
          <span
            key={idx}
            style={{
              position: 'relative',
              display: 'inline-block',
              color,
              textShadow: shadow,
            }}
          >
            {item.ch}
            {isInError && (
              <svg
                viewBox="0 0 24 10"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 8,
                  width: '100%',
                  height: 14,
                  overflow: 'visible',
                  filter: `drop-shadow(0 0 8px ${errorColor})`,
                }}
              >
                <path
                  d="M0 6 Q 4 1, 8 6 T 16 6 T 24 6"
                  fill="none"
                  stroke={errorColor}
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </span>
        );
      })}

      {showCursor && (
        <span
          style={{
            display: 'inline-block',
            width: 8,
            height: fontSize * 1.06,
            marginLeft: 4,
            borderRadius: 3,
            backgroundColor: cursorColor,
            opacity: cursorOpacity,
            boxShadow: `0 0 12px ${cursorColor}, 0 0 28px ${cursorColor}cc, 0 0 54px ${cursorColor}77`,
          }}
        />
      )}
    </span>
  );
};
