import type { PaletteConfig, StudioConfig } from './types';

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  palette: PaletteConfig;
  primaryTab: string;
  secondaryTab: string;
  breadcrumb: [string, string, string];
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'coming-up-roses',
    name: 'Coming Up Roses',
    description: 'Deep black with rose red, petal pink, magenta, warm amber, stem green & moon blue',
    palette: {
      background: '#000000',
      roseRed: '#ff2d55',
      petalPink: '#ff7eb6',
      magenta: '#d63cff',
      warmAmber: '#ffb347',
      stemGreen: '#3ddc97',
      moonBlue: '#6ec8ff',
    },
    primaryTab: 'coming_up_roses.ts',
    secondaryTab: 'garden.types.ts',
    breadcrumb: ['src', 'roses.ts', 'fn comingUpRoses'],
  },
  {
    id: 'midnight-sakura',
    name: 'Midnight Sakura',
    description: 'Tender blossom pinks, soft lavender, ice cyan & peach',
    palette: {
      background: '#000000',
      roseRed: '#ff5c8a',
      petalPink: '#ffa8d5',
      magenta: '#b57bff',
      warmAmber: '#ffca85',
      stemGreen: '#6ee7b7',
      moonBlue: '#7dd3fc',
    },
    primaryTab: 'sakura_drift.ts',
    secondaryTab: 'petals.d.ts',
    breadcrumb: ['src', 'blossom.ts', 'fn driftSlowly'],
  },
  {
    id: 'cyber-thorn',
    name: 'Cyber Thorn',
    description: 'High-contrast crimson, electric violet, acid mint & ice blue',
    palette: {
      background: '#000000',
      roseRed: '#ff1744',
      petalPink: '#ff6ec7',
      magenta: '#aa00ff',
      warmAmber: '#ffd740',
      stemGreen: '#00e676',
      moonBlue: '#00e5ff',
    },
    primaryTab: 'thorn_protocol.ts',
    secondaryTab: 'glitch.spec.ts',
    breadcrumb: ['src', 'signal.ts', 'fn intercept'],
  },
  {
    id: 'amber-vinyl',
    name: 'Amber Vinyl',
    description: 'Warm nostalgic tungsten amber, coral red, sage & twilight blue',
    palette: {
      background: '#000000',
      roseRed: '#ff6b6b',
      petalPink: '#ff9ebb',
      magenta: '#e879f9',
      warmAmber: '#ffbe55',
      stemGreen: '#5eead4',
      moonBlue: '#93c5fd',
    },
    primaryTab: 'late_night.ts',
    secondaryTab: 'tape_loop.ts',
    breadcrumb: ['src', 'vinyl.ts', 'fn playSideA'],
  },
];

export const DEFAULT_LYRICS = `[00:02.0] water the roses twice
[00:06.5] mind the thorns
[00:11.0] leave the porch light on
[00:15.5] count the petals slowly

[00:21.0] hold the door a little longer
[00:25.5] hold the door a little longer
[00:30.0] mind the thorns
[00:34.5] keep the garden alive`;

export const DEFAULT_CONFIG: StudioConfig = {
  width: 1080,
  height: 1920,
  fps: 30,
  durationSeconds: 38,
  audioVolume: 1,
  themeId: 'coming-up-roses',
  palette: { ...THEME_PRESETS[0].palette },
  typography: {
    activeFontSize: 102,
    activeLineHeight: 1.24,
    charWidthRatio: 0.602,
    lineLeftPaddingPx: 96,
    panTriggerChars: 9,
    cursorTargetScreenX: 810,
  },
  layout: {
    activeBandTopPx: 740,
    activeBandHeightPx: 164,
    maxPreviousLines: 5,
    previousLineStepPx: 136,
  },
  camera: {
    perspectivePx: 900,
    rotateXMinDeg: 4,
    rotateXMaxDeg: 8,
    rotateYAmpDeg: 10,
    rotateZAmpDeg: 3,
    translateZAmpPx: 26,
    shakeOnError: true,
    shakeDurationMs: 360,
    shakeAmplitudePx: 14,
    shakeRotateZAmpDeg: 1.4,
  },
  typing: {
    minCharMs: 45,
    maxCharMs: 110,
    dotPauseMs: 165,
    parenPauseMs: 145,
    lineEndMinPauseMs: 420,
    typoCount: 3,
    typoPauseMs: 420,
    backspaceMs: 68,
    autocompleteCount: 2,
    autocompleteHoldMs: 560,
    autocompleteBurstMs: 28,
    preserveAllWords: true,
  },
  toasts: {
    maxCount: 4,
    durationMs: 2450,
    pills: [
      { id: 'thorn', tone: 'red', label: 'thorn detected', icon: 'alert' },
      { id: 'drift', tone: 'amber', label: 'petals drifting', icon: 'sparkles' },
      { id: 'compiled', tone: 'green', label: 'bloom compiled', icon: 'check' },
      { id: 'signal', tone: 'blue', label: 'signal steady', icon: 'info' },
    ],
  },
  effects: {
    filmGrainOpacity: 0.04,
    vignetteStrength: 0.74,
    chromaticBasePx: 0.6,
    chromaticGlitchPx: 7.5,
    scanlineBaseOpacity: 0.06,
    scanlineGlitchOpacity: 0.24,
    showPetals: true,
    petalCount: 14,
  },
  editorChrome: {
    showChrome: true,
    primaryTab: THEME_PRESETS[0].primaryTab,
    secondaryTab: THEME_PRESETS[0].secondaryTab,
    breadcrumb: [...THEME_PRESETS[0].breadcrumb],
  },
};
