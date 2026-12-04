import React from 'react';
import { Box, Braces, Sparkles } from 'lucide-react';
import type { AutocompleteOption } from '../convert';
import type { PaletteConfig } from '../types';

interface AutocompleteDropdownProps {
  options: AutocompleteOption[];
  leftPx: number;
  topPx: number;
  palette: PaletteConfig;
}

export const AutocompleteDropdown: React.FC<AutocompleteDropdownProps> = ({
  options,
  leftPx,
  topPx,
  palette,
}) => {
  return (
    <div
      style={{
        position: 'absolute',
        left: leftPx,
        top: topPx,
        width: 450,
        borderRadius: 14,
        backgroundColor: 'rgba(13, 16, 26, 0.94)',
        border: `1px solid ${palette.moonBlue}55`,
        boxShadow: `0 18px 46px rgba(0, 0, 0, 0.85), 0 0 26px ${palette.moonBlue}2a`,
        padding: 8,
        zIndex: 30,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      }}
    >
      {options.map((opt, idx) => {
        const isSelected = idx === 0;
        const iconColor =
          opt.kind === 'method'
            ? isSelected
              ? palette.moonBlue
              : palette.magenta
            : opt.kind === 'property'
            ? palette.warmAmber
            : palette.stemGreen;

        return (
          <div
            key={opt.label}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              borderRadius: 9,
              backgroundColor: isSelected ? 'rgba(46, 128, 224, 0.34)' : 'transparent',
              borderLeft: isSelected
                ? `4px solid ${palette.moonBlue}`
                : '4px solid transparent',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 30,
                  height: 30,
                  borderRadius: 7,
                  backgroundColor: `${iconColor}22`,
                  border: `1px solid ${iconColor}66`,
                  color: iconColor,
                }}
              >
                {opt.kind === 'method' ? (
                  <Box size={18} strokeWidth={2.3} />
                ) : opt.kind === 'property' ? (
                  <Braces size={18} strokeWidth={2.3} />
                ) : (
                  <Sparkles size={18} strokeWidth={2.3} />
                )}
              </span>
              <span
                style={{
                  fontSize: 30,
                  fontWeight: isSelected ? 800 : 600,
                  color: isSelected ? '#ffffff' : 'rgba(216, 222, 238, 0.78)',
                  textShadow: isSelected ? `0 0 12px ${palette.moonBlue}88` : undefined,
                }}
              >
                {opt.label}
              </span>
            </div>

            <span
              style={{
                fontSize: 20,
                fontWeight: 500,
                color: isSelected ? 'rgba(195, 228, 255, 0.85)' : 'rgba(155, 165, 190, 0.5)',
              }}
            >
              {opt.detail}
            </span>
          </div>
        );
      })}
    </div>
  );
};
