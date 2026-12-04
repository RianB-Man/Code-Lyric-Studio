import React from 'react';
import type { StudioConfig } from '../types';

interface TopEditorChromeProps {
  config: StudioConfig;
}

export const TopEditorChrome: React.FC<TopEditorChromeProps> = ({ config }) => {
  if (!config.editorChrome.showChrome) {
    return null;
  }

  const { palette, editorChrome } = config;

  return (
    <div
      style={{
        position: 'absolute',
        top: -12,
        left: -24,
        right: -40,
        zIndex: 25,
        pointerEvents: 'none',
        filter: 'blur(1.4px)',
        opacity: 0.62,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        transform: 'perspective(900px) rotateX(6deg) rotateY(-3deg)',
        transformOrigin: 'top center',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 6,
          paddingTop: 28,
          paddingLeft: 44,
          background: 'linear-gradient(180deg, rgba(16,18,24,0.94) 0%, rgba(10,12,18,0.82) 100%)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '18px 34px 16px 26px',
            background: 'rgba(28, 30, 40, 0.72)',
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
            borderTop: `2px solid ${palette.stemGreen}`,
            borderLeft: '1px solid rgba(255,255,255,0.08)',
            borderRight: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '3px 8px',
              borderRadius: 5,
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: '#06150e',
              backgroundColor: palette.stemGreen,
              boxShadow: `0 0 12px ${palette.stemGreen}88`,
            }}
          >
            TS
          </span>
          <span
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: 'rgba(245, 245, 255, 0.92)',
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            {editorChrome.primaryTab}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '18px 32px 16px 26px',
            background: 'rgba(18, 20, 28, 0.45)',
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
            borderTop: '1px solid rgba(255,255,255,0.05)',
            opacity: 0.6,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '3px 7px',
              borderRadius: 5,
              fontSize: 18,
              fontWeight: 800,
              color: '#06131c',
              backgroundColor: palette.moonBlue,
              opacity: 0.75,
            }}
          >
            TS
          </span>
          <span
            style={{
              fontSize: 26,
              fontWeight: 600,
              color: 'rgba(200, 208, 224, 0.65)',
              whiteSpace: 'nowrap',
            }}
          >
            {editorChrome.secondaryTab}
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '14px 48px',
          background: 'rgba(10, 11, 16, 0.68)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
          fontSize: 24,
          fontWeight: 600,
          color: 'rgba(198, 206, 224, 0.7)',
          whiteSpace: 'nowrap',
        }}
      >
        {editorChrome.breadcrumb.map((part, idx) => {
          const isLast = idx === editorChrome.breadcrumb.length - 1;
          return (
            <React.Fragment key={`${idx}-${part}`}>
              {idx > 0 && (
                <span style={{ color: 'rgba(150, 160, 185, 0.45)', fontSize: 22 }}>&gt;</span>
              )}
              <span
                style={{
                  color: isLast ? palette.petalPink : 'rgba(205, 212, 230, 0.72)',
                  textShadow: isLast ? `0 0 10px ${palette.petalPink}44` : undefined,
                }}
              >
                {part}
              </span>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
