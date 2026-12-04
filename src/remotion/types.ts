export type TokenRole = 'keyword' | 'object' | 'method' | 'string' | 'bracket';

export type NeonColorKey =
  | 'roseRed'
  | 'petalPink'
  | 'magenta'
  | 'warmAmber'
  | 'stemGreen'
  | 'moonBlue';

export interface ToastDefinition {
  id: string;
  tone: 'red' | 'amber' | 'green' | 'blue';
  label: string;
  icon: 'alert' | 'sparkles' | 'check' | 'info';
}

export interface PaletteConfig {
  background: string;
  roseRed: string;
  petalPink: string;
  magenta: string;
  warmAmber: string;
  stemGreen: string;
  moonBlue: string;
}

export interface StudioConfig {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  audioVolume: number;
  themeId: string;
  palette: PaletteConfig;
  typography: {
    activeFontSize: number;
    activeLineHeight: number;
    charWidthRatio: number;
    lineLeftPaddingPx: number;
    panTriggerChars: number;
    cursorTargetScreenX: number;
  };
  layout: {
    activeBandTopPx: number;
    activeBandHeightPx: number;
    maxPreviousLines: number;
    previousLineStepPx: number;
  };
  camera: {
    perspectivePx: number;
    rotateXMinDeg: number;
    rotateXMaxDeg: number;
    rotateYAmpDeg: number;
    rotateZAmpDeg: number;
    translateZAmpPx: number;
    shakeOnError: boolean;
    shakeDurationMs: number;
    shakeAmplitudePx: number;
    shakeRotateZAmpDeg: number;
  };
  typing: {
    minCharMs: number;
    maxCharMs: number;
    dotPauseMs: number;
    parenPauseMs: number;
    lineEndMinPauseMs: number;
    typoCount: number;
    typoPauseMs: number;
    backspaceMs: number;
    autocompleteCount: number;
    autocompleteHoldMs: number;
    autocompleteBurstMs: number;
    preserveAllWords: boolean;
  };
  toasts: {
    maxCount: number;
    durationMs: number;
    pills: ToastDefinition[];
  };
  effects: {
    filmGrainOpacity: number;
    vignetteStrength: number;
    chromaticBasePx: number;
    chromaticGlitchPx: number;
    scanlineBaseOpacity: number;
    scanlineGlitchOpacity: number;
    showPetals: boolean;
    petalCount: number;
  };
  editorChrome: {
    showChrome: boolean;
    primaryTab: string;
    secondaryTab: string;
    breadcrumb: [string, string, string];
  };
}

export type CompositionProps = {
  config: StudioConfig;
  lyricsRaw: string;
  audioUrl: string | null;
} & Record<string, unknown>;
