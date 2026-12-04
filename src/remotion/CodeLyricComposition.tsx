import React, { useMemo } from 'react';
import { Audio } from '@remotion/media';
import { loadFont } from '@remotion/google-fonts/JetBrainsMono';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { buildTimeline, evaluateLineAtTime, type RenderedChar } from './convert';
import { AutocompleteDropdown } from './components/AutocompleteDropdown';
import { CodeTokensLine } from './components/CodeTokensLine';
import { FallingPetals } from './components/FallingPetals';
import { PostEffects } from './components/PostEffects';
import { ToastPill } from './components/ToastPill';
import { TopEditorChrome } from './components/TopEditorChrome';
import type { CompositionProps } from './types';

const { fontFamily: loadedJetBrainsMono } = loadFont('normal', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
});

function toRenderedCharsFromLine(
  tokens: Array<{ text: string; role: RenderedChar['role']; color: string }>,
): RenderedChar[] {
  const out: RenderedChar[] = [];
  for (const t of tokens) {
    for (let i = 0; i < t.text.length; i++) {
      out.push({ ch: t.text[i], role: t.role, color: t.color });
    }
  }
  return out;
}

export const CodeLyricComposition: React.FC<CompositionProps> = ({
  config,
  lyricsRaw,
  audioUrl,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tMs = (frame / fps) * 1000;

  const { palette, typography, layout, camera, toasts, effects } = config;
  const timeline = useMemo(() => buildTimeline(lyricsRaw, config), [lyricsRaw, config]);

  let activeLineIdx = -1;
  for (let i = 0; i < timeline.lines.length; i++) {
    if (timeline.lines[i].startMs <= tMs) {
      activeLineIdx = i;
    } else {
      break;
    }
  }

  const activeLine = activeLineIdx >= 0 ? timeline.lines[activeLineIdx] : null;
  const activeState = activeLine ? evaluateLineAtTime(activeLine, tMs, palette) : null;

  const lineAgeMs = activeLine ? Math.max(0, tMs - activeLine.startMs) : 9999;
  const pushProgress = activeLine
    ? interpolate(lineAgeMs, [0, 340], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.out(Easing.cubic),
      })
    : 1;
  const incomingOffsetY = activeLine ? (1 - pushProgress) * 32 : 0;
  const incomingOpacity = activeLine
    ? interpolate(lineAgeMs, [0, 130], [0.2, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;

  const tSec = frame / fps;
  const rotateXMid = (camera.rotateXMinDeg + camera.rotateXMaxDeg) * 0.5;
  const rotateXAmp = (camera.rotateXMaxDeg - camera.rotateXMinDeg) * 0.5;
  const driftRotateX =
    rotateXMid +
    Math.sin(tSec * 0.24) * rotateXAmp * 0.72 +
    Math.cos(tSec * 0.13) * rotateXAmp * 0.28;
  const driftRotateY =
    Math.sin(tSec * 0.17 + 0.6) * camera.rotateYAmpDeg * 0.72 +
    Math.sin(tSec * 0.31) * camera.rotateYAmpDeg * 0.28;
  const driftRotateZ =
    Math.cos(tSec * 0.21 + 1.1) * camera.rotateZAmpDeg * 0.75 +
    Math.sin(tSec * 0.37) * camera.rotateZAmpDeg * 0.25;
  const driftTranslateZ =
    Math.sin(tSec * 0.29) * camera.translateZAmpPx * 0.7 +
    Math.cos(tSec * 0.14) * camera.translateZAmpPx * 0.3;

  let shakeX = 0;
  let shakeY = 0;
  let shakeRotZ = 0;
  if (camera.shakeOnError) {
    for (const line of timeline.lines) {
      for (const ew of line.errorWindows) {
        if (tMs >= ew.startMs && tMs <= ew.startMs + camera.shakeDurationMs) {
          const localProgress = (tMs - ew.startMs) / camera.shakeDurationMs;
          const decay = Math.pow(1 - localProgress, 2);
          shakeX += Math.sin(frame * 2.7) * camera.shakeAmplitudePx * decay;
          shakeY += Math.cos(frame * 3.3) * camera.shakeAmplitudePx * 0.6 * decay;
          shakeRotZ += Math.sin(frame * 3.9) * camera.shakeRotateZAmpDeg * decay;
        }
      }
    }
  }

  let glitchIntensity = 0;
  for (const g of timeline.glitches) {
    if (tMs >= g.startMs && tMs <= g.endMs) {
      const mid = (g.startMs + g.endMs) * 0.5;
      const half = (g.endMs - g.startMs) * 0.5;
      const env = Math.max(0, 1 - Math.abs(tMs - mid) / Math.max(1, half));
      glitchIntensity = Math.max(glitchIntensity, env * g.intensity);
    }
  }

  const charAdvancePx = typography.activeFontSize * typography.charWidthRatio;
  const activeChars = activeState ? activeState.chars : [];
  const cursorOffsetPx =
    typography.lineLeftPaddingPx + activeChars.length * charAdvancePx;
  const panThresholdPx =
    typography.lineLeftPaddingPx + typography.panTriggerChars * charAdvancePx;
  const activeLinePanX =
    cursorOffsetPx > panThresholdPx
      ? Math.min(0, typography.cursorTargetScreenX - cursorOffsetPx)
      : 0;
  const subtleCameraPanX = activeLinePanX * 0.04;

  const cursorOpacity = activeState?.isTypingActive
    ? 1
    : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin((tMs / 1000) * Math.PI * 3.4));

  const cursorColor = activeState ? activeState.cursorColor : palette.petalPink;
  const bandAccentColor = activeLine ? activeLine.dominantColor : palette.petalPink;

  const prevStartIdx = Math.max(0, activeLineIdx - layout.maxPreviousLines);
  const previousLines =
    activeLineIdx > 0 ? timeline.lines.slice(prevStartIdx, activeLineIdx) : [];

  const visibleToasts = timeline.toasts.filter(
    (toast) => tMs >= toast.startMs && tMs <= toast.endMs,
  );

  const chromaOffsetPx =
    effects.chromaticBasePx +
    glitchIntensity * (effects.chromaticGlitchPx - effects.chromaticBasePx);

  const renderEditorStage = (
    overrideColor?: string,
    stageShiftX = 0,
    stageOpacity = 1,
    isChromaGhost = false,
  ) => (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: stageOpacity,
        pointerEvents: 'none',
        mixBlendMode: isChromaGhost ? 'screen' : 'normal',
        transform: `perspective(${camera.perspectivePx}px) translate3d(${(
          shakeX +
          subtleCameraPanX +
          stageShiftX
        ).toFixed(2)}px, ${shakeY.toFixed(2)}px, ${driftTranslateZ.toFixed(
          2,
        )}px) rotateX(${driftRotateX.toFixed(2)}deg) rotateY(${driftRotateY.toFixed(
          2,
        )}deg) rotateZ(${(driftRotateZ + shakeRotZ).toFixed(2)}deg)`,
        transformOrigin: '50% 42%',
      }}
    >
      {!isChromaGhost && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: layout.activeBandTopPx + layout.activeBandHeightPx * 0.5,
            width: 1120,
            height: 520,
            transform: 'translate(-50%, -50%)',
            background: `radial-gradient(ellipse at center, ${bandAccentColor}24 0%, ${cursorColor}12 36%, rgba(0,0,0,0) 72%)`,
            filter: 'blur(24px)',
          }}
        />
      )}

      {previousLines.map((line, i) => {
        const rawStepsUp = previousLines.length - i;
        const animatedStepsUp = rawStepsUp - (1 - pushProgress) * 0.14;

        const topY = layout.activeBandTopPx - animatedStepsUp * layout.previousLineStepPx;
        const scale = Math.max(0.32, Math.pow(0.76, animatedStepsUp));
        const opacity = Math.max(0, 0.66 * Math.pow(0.64, animatedStepsUp - 1));
        const blurPx = Math.min(13, 1.35 * Math.pow(1.62, animatedStepsUp - 1));
        const tiltXDeg = Math.min(26, animatedStepsUp * 4.5);

        const prevChars = toRenderedCharsFromLine(line.tokens);

        return (
          <div
            key={line.index}
            style={{
              position: 'absolute',
              left: typography.lineLeftPaddingPx,
              top: topY,
              height: layout.activeBandHeightPx,
              display: 'flex',
              alignItems: 'center',
              opacity,
              filter: isChromaGhost ? undefined : `blur(${blurPx.toFixed(2)}px)`,
              transform: `perspective(800px) rotateX(${tiltXDeg.toFixed(1)}deg) scale(${scale.toFixed(
                3,
              )})`,
              transformOrigin: 'left center',
              whiteSpace: 'nowrap',
            }}
          >
            <CodeTokensLine
              chars={prevChars}
              fontSize={typography.activeFontSize}
              lineHeight={typography.activeLineHeight}
              errorColor={palette.roseRed}
              glowMultiplier={0.65}
              tintOverrideColor={overrideColor}
            />
          </div>
        );
      })}

      {!isChromaGhost && (
        <div
          style={{
            position: 'absolute',
            left: -160,
            right: -160,
            top: layout.activeBandTopPx,
            height: layout.activeBandHeightPx,
            background:
              'linear-gradient(90deg, rgba(255,255,255,0.025) 0%, rgba(255,255,255,0.055) 50%, rgba(255,255,255,0.025) 100%)',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            boxShadow: `inset 0 0 42px ${bandAccentColor}14`,
          }}
        />
      )}

      <div
        style={{
          position: 'absolute',
          left: typography.lineLeftPaddingPx,
          top: layout.activeBandTopPx,
          height: layout.activeBandHeightPx,
          display: 'flex',
          alignItems: 'center',
          opacity: incomingOpacity,
          transform: `translate3d(${activeLinePanX.toFixed(2)}px, ${incomingOffsetY.toFixed(
            2,
          )}px, 0)`,
          whiteSpace: 'nowrap',
        }}
      >
        <CodeTokensLine
          chars={activeChars}
          fontSize={typography.activeFontSize}
          lineHeight={typography.activeLineHeight}
          errorColor={palette.roseRed}
          errorRange={activeState?.errorRange ?? null}
          showCursor={!isChromaGhost}
          cursorColor={cursorColor}
          cursorOpacity={cursorOpacity}
          glowMultiplier={1}
          tintOverrideColor={overrideColor}
        />

        {!isChromaGhost &&
          activeState?.autocomplete &&
          (() => {
            const dropdownWidth = 450;
            const anchorLocalX = activeState.autocomplete.anchorCharIdx * charAdvancePx;
            const anchorScreenX =
              typography.lineLeftPaddingPx + anchorLocalX + activeLinePanX;
            const clampedScreenLeft = Math.max(
              48,
              Math.min(anchorScreenX - 28, config.width - dropdownWidth - 72),
            );
            const localLeftPx =
              clampedScreenLeft - typography.lineLeftPaddingPx - activeLinePanX;

            return (
              <AutocompleteDropdown
                options={activeState.autocomplete.options}
                leftPx={localLeftPx}
                topPx={layout.activeBandHeightPx - 8}
                palette={palette}
              />
            );
          })()}
      </div>

      {!isChromaGhost && (
        <div
          style={{
            position: 'absolute',
            left: typography.lineLeftPaddingPx,
            top: layout.activeBandTopPx + layout.activeBandHeightPx + 10,
            height: layout.activeBandHeightPx,
            display: 'flex',
            alignItems: 'center',
            opacity: 0.22,
            filter: 'blur(5.5px)',
            transform: `translateX(${activeLinePanX.toFixed(2)}px) scaleY(-0.82)`,
            transformOrigin: 'left center',
            whiteSpace: 'nowrap',
            WebkitMaskImage:
              'linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.4) 55%, rgba(0,0,0,0) 100%)',
            maskImage:
              'linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.4) 55%, rgba(0,0,0,0) 100%)',
          }}
        >
          <CodeTokensLine
            chars={activeChars}
            fontSize={typography.activeFontSize}
            lineHeight={typography.activeLineHeight}
            errorColor={palette.roseRed}
            errorRange={activeState?.errorRange ?? null}
            showCursor
            cursorColor={cursorColor}
            cursorOpacity={cursorOpacity * 0.75}
            glowMultiplier={0.75}
          />
        </div>
      )}
    </div>
  );

  return (
    <div
      style={{
        position: 'relative',
        width: config.width,
        height: config.height,
        backgroundColor: palette.background,
        overflow: 'hidden',
        fontFamily: loadedJetBrainsMono || "'JetBrains Mono', 'Fira Code', monospace",
      }}
    >
      {audioUrl && <Audio src={audioUrl} volume={config.audioVolume} />}

      {effects.showPetals && (
        <FallingPetals
          frame={frame}
          width={config.width}
          count={effects.petalCount}
          palette={palette}
        />
      )}

      {chromaOffsetPx > 0.3 && (
        <>
          {renderEditorStage(
            palette.roseRed,
            -chromaOffsetPx,
            0.14 + glitchIntensity * 0.36,
            true,
          )}
          {renderEditorStage(
            palette.moonBlue,
            chromaOffsetPx,
            0.14 + glitchIntensity * 0.36,
            true,
          )}
        </>
      )}

      {renderEditorStage()}

      <TopEditorChrome config={config} />

      {visibleToasts.map((toast, idx) => (
        <ToastPill
          key={`${toast.pill.id}-${toast.startMs}`}
          pill={toast.pill}
          elapsedMs={tMs - toast.startMs}
          durationMs={toasts.durationMs}
          topPx={layout.activeBandTopPx - 58 - idx * 68}
          palette={palette}
        />
      ))}

      <PostEffects frame={frame} glitchIntensity={glitchIntensity} config={config} />
    </div>
  );
};
