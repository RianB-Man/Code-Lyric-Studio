import React from 'react';
import type { StudioConfig } from '../types';

interface PostEffectsProps {
  frame: number;
  glitchIntensity: number;
  config: StudioConfig;
}

export const PostEffects: React.FC<PostEffectsProps> = ({
  frame,
  glitchIntensity,
  config,
}) => {
  const { effects, palette } = config;
  const scanlineOpacity =
    effects.scanlineBaseOpacity +
    glitchIntensity * (effects.scanlineGlitchOpacity - effects.scanlineBaseOpacity);

  const bar1Top = 260 + ((frame * 137) % 620);
  const bar2Top = 440 + ((frame * 251) % 520);
  const bar1Height = 6 + ((frame * 19) % 18);
  const bar2Height = 4 + ((frame * 31) % 14);

  const grainOffsetX = -((frame * 73) % 190);
  const grainOffsetY = -((frame * 47) % 190);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 40,
          opacity: scanlineOpacity,
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {glitchIntensity > 0.08 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 41,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: bar1Top,
              height: bar1Height,
              background: `linear-gradient(90deg, transparent 0%, ${palette.roseRed}44 25%, ${palette.moonBlue}44 72%, transparent 100%)`,
              opacity: Math.min(1, glitchIntensity * 0.85),
              mixBlendMode: 'screen',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: bar2Top,
              height: bar2Height,
              background: `linear-gradient(90deg, transparent 10%, ${palette.magenta}38 50%, transparent 92%)`,
              opacity: Math.min(1, glitchIntensity * 0.7),
              mixBlendMode: 'screen',
            }}
          />
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 42,
          background: `radial-gradient(ellipse 76% 68% at 50% 44%, rgba(0,0,0,0) 42%, rgba(0,0,0,${
            effects.vignetteStrength * 0.65
          }) 78%, rgba(0,0,0,0.96) 100%)`,
        }}
      />

      {effects.filmGrainOpacity > 0 && (
        <svg
          width="1320"
          height="2160"
          style={{
            position: 'absolute',
            left: grainOffsetX,
            top: grainOffsetY,
            width: 1320,
            height: 2160,
            opacity: effects.filmGrainOpacity,
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            zIndex: 45,
          }}
        >
          <filter id="studio-film-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves={2}
              seed={(frame % 24) + 1}
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#studio-film-grain)" />
        </svg>
      )}
    </>
  );
};
