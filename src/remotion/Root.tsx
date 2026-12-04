import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import { CodeLyricComposition } from './CodeLyricComposition';
import { DEFAULT_CONFIG, DEFAULT_LYRICS } from './presets';
import type { CompositionProps } from './types';

const calculateMetadata: CalculateMetadataFunction<CompositionProps> = ({ props }) => {
  const cfg = props?.config ?? DEFAULT_CONFIG;
  return {
    durationInFrames: Math.max(30, Math.round(cfg.durationSeconds * cfg.fps)),
    fps: cfg.fps,
    width: cfg.width,
    height: cfg.height,
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CodeLyricStudio"
      component={CodeLyricComposition}
      durationInFrames={Math.round(DEFAULT_CONFIG.durationSeconds * DEFAULT_CONFIG.fps)}
      fps={DEFAULT_CONFIG.fps}
      width={DEFAULT_CONFIG.width}
      height={DEFAULT_CONFIG.height}
      defaultProps={{
        config: DEFAULT_CONFIG,
        lyricsRaw: DEFAULT_LYRICS,
        audioUrl: null,
      }}
      calculateMetadata={calculateMetadata}
    />
  );
};
