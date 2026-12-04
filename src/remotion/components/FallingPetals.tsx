import React from 'react';
import type { PaletteConfig } from '../types';

interface FallingPetalsProps {
  frame: number;
  width: number;
  count: number;
  palette: PaletteConfig;
}

interface PetalSpec {
  id: number;
  startXRatio: number;
  startY: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  scale: number;
  baseRot: number;
  rotSpeed: number;
  blurPx: number;
  opacity: number;
  usePink: boolean;
}

function createPetalRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PETAL_POOL: PetalSpec[] = Array.from({ length: 32 }, (_, i) => {
  const rng = createPetalRng(0x524f5345 + i * 7919);
  const r1 = rng();
  const r2 = rng();
  const r3 = rng();
  const r4 = rng();
  const r5 = rng();

  return {
    id: i,
    startXRatio: 0.06 + r1 * 0.88,
    startY: r2 * 960,
    speedY: 0.9 + r3 * 1.25,
    swayAmp: 28 + r4 * 46,
    swayFreq: 0.016 + r5 * 0.014,
    phase: r3 * Math.PI * 2,
    scale: 0.55 + r4 * 0.72,
    baseRot: r5 * 360,
    rotSpeed: (r1 - 0.5) * 1.1,
    blurPx: 3.5 + r2 * 4.5,
    opacity: 0.075 + r3 * 0.11,
    usePink: i % 3 === 0,
  };
});

export const FallingPetals: React.FC<FallingPetalsProps> = ({
  frame,
  width,
  count,
  palette,
}) => {
  if (count <= 0) {
    return null;
  }

  const bandStartY = 1040;
  const bandSpanY = 980;
  const petals = PETAL_POOL.slice(0, Math.min(PETAL_POOL.length, count));

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 8,
      }}
    >
      {petals.map((p) => {
        const y = bandStartY + ((p.startY + frame * p.speedY) % bandSpanY);
        const x = p.startXRatio * width + Math.sin(frame * p.swayFreq + p.phase) * p.swayAmp;
        const rot = p.baseRot + frame * p.rotSpeed;
        const tiltScaleY = 0.72 + 0.28 * Math.cos(frame * 0.025 + p.phase);
        const color = p.usePink ? palette.petalPink : palette.roseRed;

        const edgeFade =
          y < 1150
            ? Math.max(0, (y - bandStartY) / 110)
            : y > 1860
            ? Math.max(0, (2000 - y) / 140)
            : 1;

        return (
          <svg
            key={p.id}
            width={64}
            height={64}
            viewBox="0 0 64 64"
            style={{
              position: 'absolute',
              left: x,
              top: y,
              opacity: p.opacity * edgeFade,
              filter: `blur(${p.blurPx.toFixed(1)}px) drop-shadow(0 0 14px ${color}66)`,
              transform: `translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${p.scale.toFixed(
                2,
              )}, ${(p.scale * tiltScaleY).toFixed(2)})`,
            }}
          >
            <path
              d="M32 6 C44 10, 52 24, 46 42 C41 55, 25 57, 19 46 C12 34, 18 14, 32 6 Z"
              fill={color}
            />
          </svg>
        );
      })}
    </div>
  );
};
