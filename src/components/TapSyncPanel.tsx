import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, Square, Undo2, Zap } from 'lucide-react';
import { formatLrcTime, parseLrc } from '../remotion/convert';

interface TapSyncPanelProps {
  audioUrl: string | null;
  lrcText: string;
  onApplyLrc: (newLrc: string) => void;
  onSeekSeconds: (sec: number) => void;
}

interface SyncItem {
  id: number;
  text: string;
  timeMs: number | null;
  isBlank: boolean;
}

function lrcToPlainText(lrc: string): string {
  return lrc
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/, ''))
    .join('\n');
}

export const TapSyncPanel: React.FC<TapSyncPanelProps> = ({
  audioUrl,
  lrcText,
  onApplyLrc,
  onSeekSeconds,
}) => {
  const [plainText, setPlainText] = useState<string>(() => lrcToPlainText(lrcText));
  const [isSyncing, setIsSyncing] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [cursorIdx, setCursorIdx] = useState(0);
  const [items, setItems] = useState<SyncItem[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const parsedLinesPreview = useMemo(() => parseLrc(lrcText), [lrcText]);

  const buildItemsFromPlain = (raw: string): SyncItem[] => {
    const existing = parseLrc(lrcText);
    let existingPtr = 0;
    return raw
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return { id: idx, text: '', timeMs: null, isBlank: true };
        }
        const matchExisting =
          existing[existingPtr] &&
          existing[existingPtr].rawText.trim().toLowerCase() === trimmed.toLowerCase()
            ? existing[existingPtr].startMs
            : null;
        existingPtr += 1;
        return { id: idx, text: trimmed, timeMs: matchExisting, isBlank: false };
      });
  };

  const syncItemsToLrc = (nextItems: SyncItem[]) => {
    const lrc = nextItems
      .map((item) => {
        if (item.isBlank) return '';
        const ms = item.timeMs ?? 0;
        return `[${formatLrcTime(ms)}] ${item.text}`;
      })
      .join('\n');
    onApplyLrc(lrc);
  };

  const nonBlankIndices = useMemo(
    () => items.map((it, idx) => (it.isBlank ? -1 : idx)).filter((idx) => idx >= 0),
    [items],
  );

  const activeItemIndex = nonBlankIndices[cursorIdx] ?? -1;
  const activeItem = activeItemIndex >= 0 ? items[activeItemIndex] : null;
  const nextItemIndex = nonBlankIndices[cursorIdx + 1] ?? -1;
  const nextItem = nextItemIndex >= 0 ? items[nextItemIndex] : null;

  const startTapSync = async () => {
    const built = buildItemsFromPlain(plainText).map((it) => ({
      ...it,
      timeMs: null,
    }));
    setItems(built);
    setCursorIdx(0);
    setIsSyncing(true);
    setCurrentTimeMs(0);

    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      try {
        await audioRef.current.play();
      } catch {
        // User can also press play manually if autoplay is blocked.
      }
    }
  };

  const stopTapSync = () => {
    setIsSyncing(false);
    if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const tapCurrentLine = () => {
    if (!isSyncing || activeItemIndex < 0) return;
    const ms = audioRef.current
      ? Math.round(audioRef.current.currentTime * 1000)
      : currentTimeMs;

    const updated = items.map((it, idx) =>
      idx === activeItemIndex ? { ...it, timeMs: ms } : it,
    );
    setItems(updated);
    syncItemsToLrc(updated);

    if (cursorIdx + 1 < nonBlankIndices.length) {
      setCursorIdx((c) => c + 1);
    } else {
      setIsSyncing(false);
      if (audioRef.current) audioRef.current.pause();
    }
  };

  const undoLastTap = () => {
    if (cursorIdx <= 0) return;
    const prevPtr = cursorIdx - 1;
    const prevItemIdx = nonBlankIndices[prevPtr];
    if (prevItemIdx === undefined) return;
    const updated = items.map((it, idx) =>
      idx === prevItemIdx ? { ...it, timeMs: null } : it,
    );
    setItems(updated);
    setCursorIdx(prevPtr);
    syncItemsToLrc(updated);
  };

  const nudgeLine = (lineNumber: number, deltaMs: number) => {
    const parsed = parseLrc(lrcText);
    const target = parsed[lineNumber];
    if (!target) return;
    const nextMs = Math.max(0, target.startMs + deltaMs);
    let ptr = 0;
    const rebuilt = lrcText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((raw) => {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        const current = parsed[ptr];
        if (!current) return raw;
        const ms = ptr === lineNumber ? nextMs : current.startMs;
        ptr += 1;
        return `[${formatLrcTime(ms)}] ${current.rawText}`;
      })
      .join('\n');
    onApplyLrc(rebuilt);
  };

  useEffect(() => {
    if (!isSyncing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') return;
        e.preventDefault();
        tapCurrentLine();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!isSyncing) return;
    let raf = 0;
    const tick = () => {
      if (audioRef.current) {
        setCurrentTimeMs(Math.round(audioRef.current.currentTime * 1000));
      } else {
        setCurrentTimeMs((t) => t + 16);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isSyncing]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {audioUrl ? (
        <audio
          ref={audioRef}
          src={audioUrl}
          controls
          style={{ width: '100%', height: 36 }}
          onTimeUpdate={() => {
            if (audioRef.current) {
              setCurrentTimeMs(Math.round(audioRef.current.currentTime * 1000));
            }
          }}
        />
      ) : (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(255, 179, 71, 0.08)',
            border: '1px solid rgba(255, 179, 71, 0.25)',
            fontSize: 12,
            color: '#ffd089',
          }}
        >
          Upload audio first for real-time audio tap-sync (or tap with the built-in timer).
        </div>
      )}

      {!isSyncing ? (
        <>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            Paste plain lyrics below (one line per lyric, blank lines separate stanzas), then click{' '}
            <strong>Start Tap-Sync</strong> and press <strong>Space</strong> as each line begins.
          </div>
          <textarea
            value={plainText}
            onChange={(e) => setPlainText(e.target.value)}
            rows={7}
            placeholder="Paste song lyrics here (one line per phrase)..."
            style={{
              width: '100%',
              resize: 'vertical',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: '#090b12',
              color: '#f3f4f8',
              padding: 10,
              fontSize: 12.5,
              lineHeight: 1.5,
              fontFamily: "'JetBrains Mono', monospace",
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={startTapSync}
              disabled={!plainText.trim()}
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid rgba(255, 45, 85, 0.5)',
                background: 'linear-gradient(135deg, #ff2d55, #d63cff)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 13,
                cursor: plainText.trim() ? 'pointer' : 'not-allowed',
                opacity: plainText.trim() ? 1 : 0.45,
              }}
            >
              <Play size={15} /> Start Tap-Sync
            </button>
            <button
              type="button"
              onClick={() => setPlainText(lrcToPlainText(lrcText))}
              title="Reload plain text from current LRC"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--panel-2)',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </>
      ) : (
        <div
          style={{
            borderRadius: 12,
            border: '1px solid rgba(255, 126, 182, 0.4)',
            background: 'linear-gradient(180deg, rgba(255,45,85,0.10), rgba(16,18,28,0.95))',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span style={{ color: '#ff7eb6', fontWeight: 700 }}>
              TAP-SYNC ACTIVE ({cursorIdx + 1}/{nonBlankIndices.length})
            </span>
            <span style={{ fontFamily: 'monospace', color: '#6ec8ff' }}>
              [{formatLrcTime(currentTimeMs)}]
            </span>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'rgba(0,0,0,0.45)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
              TAP NOW WHEN SUNG:
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
              {activeItem?.text ?? 'Done!'}
            </div>
            {nextItem && (
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                Next: {nextItem.text}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={tapCurrentLine}
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid rgba(110, 200, 255, 0.6)',
                background: 'rgba(110, 200, 255, 0.2)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Zap size={16} /> Tap Line (Space)
            </button>
            <button
              type="button"
              onClick={undoLastTap}
              disabled={cursorIdx <= 0}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--panel-2)',
                color: 'var(--text)',
                cursor: cursorIdx > 0 ? 'pointer' : 'not-allowed',
              }}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              onClick={stopTapSync}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(255,45,85,0.4)',
                background: 'rgba(255,45,85,0.16)',
                color: '#ff9bb0',
                cursor: 'pointer',
              }}
            >
              <Square size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Fine-tune synced lines */}
      {parsedLinesPreview.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 220,
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {parsedLinesPreview.map((line, i) => (
            <div
              key={`${line.index}-${line.startMs}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.05)',
                fontSize: 12,
              }}
            >
              <button
                type="button"
                onClick={() => onSeekSeconds(line.startMs / 1000)}
                style={{
                  border: 'none',
                  background: 'rgba(110, 200, 255, 0.14)',
                  color: '#6ec8ff',
                  borderRadius: 6,
                  padding: '3px 6px',
                  fontFamily: 'monospace',
                  fontSize: 11,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {formatLrcTime(line.startMs)}
              </button>
              <span
                style={{
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: '#dde2f0',
                }}
              >
                {line.rawText}
              </span>
              <button
                type="button"
                onClick={() => nudgeLine(i, -100)}
                style={nudgeBtnStyle}
                title="-0.1s"
              >
                -0.1
              </button>
              <button
                type="button"
                onClick={() => nudgeLine(i, 100)}
                style={nudgeBtnStyle}
                title="+0.1s"
              >
                +0.1
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const nudgeBtnStyle: React.CSSProperties = {
  border: '1px solid rgba(255,255,255,0.1)',
  background: 'rgba(255,255,255,0.04)',
  color: '#b7bed2',
  borderRadius: 5,
  padding: '2px 5px',
  fontSize: 10.5,
  cursor: 'pointer',
  flexShrink: 0,
};
