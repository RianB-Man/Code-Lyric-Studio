import type {
  NeonColorKey,
  PaletteConfig,
  StudioConfig,
  ToastDefinition,
  TokenRole,
} from './types';

export interface ParsedLyricLine {
  index: number;
  stanzaIndex: number;
  startMs: number;
  rawText: string;
}

export interface CodeToken {
  text: string;
  role: TokenRole;
  color: string;
}

export interface AutocompleteOption {
  label: string;
  kind: 'method' | 'property' | 'event';
  detail: string;
}

export type LineEvent =
  | {
      type: 'char';
      atMs: number;
      ch: string;
      role: TokenRole;
      color: string;
      isError?: boolean;
    }
  | {
      type: 'backspace';
      atMs: number;
    }
  | {
      type: 'error_pause';
      atMs: number;
      endMs: number;
      errorStartIdx: number;
      errorEndIdx: number;
    }
  | {
      type: 'autocomplete';
      atMs: number;
      endMs: number;
      anchorCharIdx: number;
      options: AutocompleteOption[];
    };

export interface ConvertedLine {
  index: number;
  stanzaIndex: number;
  startMs: number;
  endMs: number;
  rawText: string;
  dominantColorKey: NeonColorKey;
  dominantColor: string;
  tokens: CodeToken[];
  fullText: string;
  events: LineEvent[];
  hasTypo: boolean;
  hasAutocomplete: boolean;
  errorWindows: Array<{ startMs: number; endMs: number }>;
}

export interface ScheduledToast {
  pill: ToastDefinition;
  startMs: number;
  endMs: number;
  lineIndex: number;
}

export interface GlitchWindow {
  startMs: number;
  endMs: number;
  intensity: number;
  kind: 'error' | 'flicker';
}

export interface TimelineData {
  lines: ConvertedLine[];
  toasts: ScheduledToast[];
  glitches: GlitchWindow[];
  totalDurationMs: number;
}

const LINE_DOMINANT_ACCENTS: NeonColorKey[] = [
  'petalPink',
  'roseRed',
  'warmAmber',
  'moonBlue',
  'magenta',
  'stemGreen',
];

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const LRC_LINE_REGEX = /^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]\s*(.*)$/;

export function formatLrcTime(ms: number): string {
  const safe = Math.max(0, ms);
  const mins = Math.floor(safe / 60000);
  const secs = (safe % 60000) / 1000;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(2).padStart(5, '0')}`;
}

export function parseLrc(rawText: string): ParsedLyricLine[] {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const parsed: ParsedLyricLine[] = [];
  let stanzaIndex = 0;
  let sawContentInStanza = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (sawContentInStanza) {
        stanzaIndex += 1;
        sawContentInStanza = false;
      }
      continue;
    }

    const match = LRC_LINE_REGEX.exec(trimmed);
    if (!match) {
      continue;
    }

    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    const text = match[3].trim();
    if (!text) {
      continue;
    }

    const startMs = Math.round((minutes * 60 + seconds) * 1000);
    parsed.push({
      index: parsed.length,
      stanzaIndex,
      startMs,
      rawText: text,
    });
    sawContentInStanza = true;
  }

  return parsed.sort((a, b) => a.startMs - b.startMs).map((line, idx) => ({ ...line, index: idx }));
}

function normalizeKey(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toCamelCase(words: string[]): string {
  if (words.length === 0) return 'state';
  return (
    words
      .map((w, i) => {
        const clean = w.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        if (!clean) return '';
        if (i === 0) return clean;
        return clean.charAt(0).toUpperCase() + clean.slice(1);
      })
      .join('') || 'state'
  );
}

const COMMON_VERBS = new Set([
  'go',
  'talk',
  'fumble',
  'fall',
  'say',
  'take',
  'flirt',
  'skip',
  'see',
  'water',
  'mind',
  'leave',
  'count',
  'hold',
  'keep',
  'watch',
  'wait',
  'stay',
  'run',
  'walk',
  'find',
  'feel',
  'feeling',
  'think',
  'appears',
  'appear',
  'hear',
  'open',
  'close',
  'make',
  'give',
  'call',
  'fade',
  'bloom',
  'grow',
  'burn',
  'chase',
]);

const STOP_WORDS = new Set(['the', 'a', 'an', 'to', 'of', 'in', 'on', 'for', 'my', 'your']);

function pickRoleColor(
  role: TokenRole,
  dominantKey: NeonColorKey,
  lineIndex: number,
  palette: PaletteConfig,
): string {
  if (role === 'keyword') return palette.magenta;
  if (role === 'string') return palette.roseRed;
  if (role === 'bracket') return palette.warmAmber;
  if (role === 'object') {
    if (dominantKey === 'warmAmber' || dominantKey === 'roseRed') return palette.warmAmber;
    return palette.petalPink;
  }
  // method
  if (dominantKey === 'stemGreen') return palette.stemGreen;
  return lineIndex % 2 === 0 ? palette.moonBlue : palette.stemGreen;
}

export function convertLineToTokens(
  line: ParsedLyricLine,
  dominantKey: NeonColorKey,
  palette: PaletteConfig,
  preserveAllWords = true,
): CodeToken[] {
  const rawWords = line.rawText.trim().split(/\s+/).filter(Boolean);
  const c = (role: TokenRole, text: string): CodeToken => ({
    text,
    role,
    color: pickRoleColor(role, dominantKey, line.index, palette),
  });

  if (rawWords.length === 0) {
    return [c('keyword', 'yield'), c('bracket', ';')];
  }

  const uniqueNormalized = new Set(rawWords.map(normalizeKey).filter(Boolean));
  if (uniqueNormalized.size === 1 && rawWords.length >= 2) {
    const keyword = line.index % 2 === 0 ? 'yield' : 'return';
    return [
      c('keyword', keyword),
      c('bracket', ' '),
      c('string', `"${line.rawText.replace(/"/g, '\\"')}"`),
      c('bracket', ';'),
    ];
  }

  if (!preserveAllWords) {
    // Compact object.method("tail") mode (drops stop-word articles)
    const verb = rawWords[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'run';
    const rest = rawWords.slice(1).filter((w) => !STOP_WORDS.has(normalizeKey(w)));
    const obj = toCamelCase([rest[0] ?? 'scene']);
    const tail = rawWords.slice(Math.min(rawWords.length, 2)).join(' ');
    return [
      c('keyword', line.index % 2 === 0 ? 'await' : 'return'),
      c('bracket', ' '),
      c('object', obj),
      c('bracket', '.'),
      c('method', verb),
      c('bracket', '('),
      c('string', `"${(tail || line.rawText).replace(/"/g, '\\"')}"`),
      c('bracket', ');'),
    ];
  }

  // Short 3-4 word lines -> `if (w0w1) w2.w3();` or `void w0.w1("w2");`
  if (rawWords.length === 4) {
    const condIdent = toCamelCase(rawWords.slice(0, 2));
    const objIdent = toCamelCase([rawWords[2]]);
    const methodIdent = toCamelCase([rawWords[3]]);
    return [
      c('keyword', 'if'),
      c('bracket', ' ('),
      c('object', condIdent),
      c('bracket', ') '),
      c('object', objIdent),
      c('bracket', '.'),
      c('method', methodIdent),
      c('bracket', '();'),
    ];
  }

  if (rawWords.length <= 3) {
    const methodIdent = toCamelCase([rawWords[0]]);
    const tail = rawWords.slice(1).join(' ');
    return [
      c('keyword', 'try'),
      c('bracket', ' { '),
      c('method', methodIdent),
      c('bracket', '('),
      c('string', `"${(tail || line.rawText).replace(/"/g, '\\"')}"`),
      c('bracket', '); }'),
    ];
  }

  const hasEarlyVerb = rawWords
    .slice(1, 3)
    .some((w) => COMMON_VERBS.has(normalizeKey(w)));
  if (rawWords.length <= 5 && !hasEarlyVerb) {
    const ident = toCamelCase(rawWords.slice(0, 2));
    const tailStr = rawWords.slice(2).join(' ');
    return [
      c('keyword', 'const'),
      c('bracket', ' '),
      c('object', ident),
      c('bracket', ' = '),
      c('string', `"${tailStr.replace(/"/g, '\\"')}"`),
      c('bracket', ';'),
    ];
  }

  let methodIdx = rawWords.findIndex(
    (w, i) => i >= 1 && i <= 2 && COMMON_VERBS.has(normalizeKey(w)),
  );
  if (methodIdx === -1) {
    methodIdx = rawWords.length >= 4 ? 2 : 1;
  }

  const objectIdent = toCamelCase(rawWords.slice(0, methodIdx));
  const methodIdent = toCamelCase([rawWords[methodIdx]]);
  const tailStr = rawWords.slice(methodIdx + 1).join(' ');
  const quotedArg = `"${(tailStr || line.rawText).replace(/"/g, '\\"')}"`;
  const templateVariant = (line.index + line.stanzaIndex) % 4;

  switch (templateVariant) {
    case 0:
      return [
        c('keyword', 'await'),
        c('bracket', ' '),
        c('object', objectIdent),
        c('bracket', '.'),
        c('method', methodIdent),
        c('bracket', '('),
        c('string', quotedArg),
        c('bracket', ');'),
      ];
    case 1:
      return [
        c('object', objectIdent),
        c('bracket', '.'),
        c('method', methodIdent),
        c('bracket', '('),
        c('string', quotedArg),
        c('bracket', ');'),
      ];
    case 2:
      return [
        c('keyword', 'yield'),
        c('bracket', ' '),
        c('object', objectIdent),
        c('bracket', '.'),
        c('method', methodIdent),
        c('bracket', '('),
        c('string', quotedArg),
        c('bracket', ');'),
      ];
    default:
      return [
        c('keyword', 'return'),
        c('bracket', ' '),
        c('object', objectIdent),
        c('bracket', '.'),
        c('method', methodIdent),
        c('bracket', '('),
        c('string', quotedArg),
        c('bracket', ');'),
      ];
  }
}

const AUTOCOMPLETE_ALTS: Record<string, [string, string]> = {
  w: ['watch', 'wait'],
  m: ['measure', 'map'],
  l: ['listen', 'load'],
  c: ['collect', 'clone'],
  h: ['handle', 'has'],
  k: ['keys', 'keepAlive'],
  g: ['get', 'guard'],
  t: ['trace', 'toString'],
  f: ['filter', 'flush'],
  s: ['subscribe', 'sync'],
  a: ['apply', 'await'],
};

const ADJACENT_KEY_MAP: Record<string, string> = {
  a: 's',
  b: 'v',
  c: 'x',
  d: 'f',
  e: 'r',
  f: 'g',
  g: 'h',
  h: 'j',
  i: 'o',
  j: 'k',
  k: 'l',
  l: 'k',
  m: 'n',
  n: 'm',
  o: 'p',
  p: 'o',
  q: 'w',
  r: 't',
  s: 'd',
  t: 'y',
  u: 'i',
  v: 'c',
  w: 'e',
  x: 'z',
  y: 'u',
  z: 'x',
};

function makeWrongChar(ch: string): string {
  const lower = ch.toLowerCase();
  const mapped = ADJACENT_KEY_MAP[lower] ?? 'x';
  return ch === lower ? mapped : mapped.toUpperCase();
}

function getAutocompleteOptions(methodName: string): AutocompleteOption[] {
  const first = methodName.charAt(0).toLowerCase();
  const alts = AUTOCOMPLETE_ALTS[first] ?? ['resolve', 'emit'];
  return [
    { label: methodName, kind: 'method', detail: '(text: string)' },
    { label: alts[0], kind: 'method', detail: '() => void' },
    { label: alts[1], kind: 'property', detail: 'readonly' },
  ];
}

interface FlatChar {
  ch: string;
  role: TokenRole;
  color: string;
  tokenIndex: number;
}

function flattenTokens(tokens: CodeToken[]): FlatChar[] {
  const chars: FlatChar[] = [];
  tokens.forEach((token, tokenIndex) => {
    for (let i = 0; i < token.text.length; i++) {
      chars.push({
        ch: token.text[i],
        role: token.role,
        color: token.color,
        tokenIndex,
      });
    }
  });
  return chars;
}

function findTypoTarget(flat: FlatChar[]): { startIdx: number; len: number } | null {
  let idx = 0;
  while (idx < flat.length) {
    const tokenIdx = flat[idx].tokenIndex;
    let end = idx;
    while (end < flat.length && flat[end].tokenIndex === tokenIdx) {
      end += 1;
    }
    const role = flat[idx].role;
    const text = flat
      .slice(idx, end)
      .map((f) => f.ch)
      .join('');
    if ((role === 'string' || role === 'method' || role === 'object') && text.length >= 5) {
      const alphaMatch = /[a-zA-Z]{4,}/.exec(text);
      if (alphaMatch && alphaMatch.index !== undefined) {
        return {
          startIdx: idx + alphaMatch.index + Math.min(2, alphaMatch[0].length - 2),
          len: 2,
        };
      }
    }
    idx = end;
  }
  return null;
}

function findAutocompleteTarget(
  tokens: CodeToken[],
  flat: FlatChar[],
): { methodName: string; triggerCharIdx: number; methodEndIdx: number } | null {
  let offset = 0;
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    if (
      token.role === 'method' &&
      token.text.length >= 4 &&
      offset > 0 &&
      flat[offset - 1]?.ch === '.'
    ) {
      return {
        methodName: token.text,
        triggerCharIdx: offset + 2,
        methodEndIdx: offset + token.text.length,
      };
    }
    offset += token.text.length;
  }
  return null;
}

function pickSpreadIndices(
  candidates: number[],
  count: number,
  excluded: Set<number>,
): Set<number> {
  const available = candidates.filter((idx) => !excluded.has(idx));
  const picked = new Set<number>();
  if (available.length === 0 || count <= 0) return picked;

  if (available.length <= count) {
    available.forEach((idx) => picked.add(idx));
    return picked;
  }

  for (let i = 0; i < count; i++) {
    const pos = Math.round(((i + 0.5) * available.length) / count);
    const clamped = Math.max(0, Math.min(available.length - 1, pos));
    let candidate = available[clamped];
    if (picked.has(candidate)) {
      const alt = available.find((x) => !picked.has(x));
      if (alt !== undefined) candidate = alt;
    }
    picked.add(candidate);
  }
  return picked;
}

export function buildTimeline(rawText: string, config: StudioConfig): TimelineData {
  const parsed = parseLrc(rawText);
  const totalDurationMs = Math.round(config.durationSeconds * 1000);
  const { typing, palette, toasts: toastConfig } = config;

  const drafts = parsed.map((line, idx) => {
    const dominantColorKey =
      LINE_DOMINANT_ACCENTS[(line.stanzaIndex * 2 + idx) % LINE_DOMINANT_ACCENTS.length];
    const tokens = convertLineToTokens(
      line,
      dominantColorKey,
      palette,
      typing.preserveAllWords,
    );
    const flat = flattenTokens(tokens);
    const nextStartMs =
      idx + 1 < parsed.length
        ? parsed[idx + 1].startMs
        : Math.max(totalDurationMs, line.startMs + 4500);
    return {
      line,
      dominantColorKey,
      tokens,
      flat,
      endMs: nextStartMs,
      availableMs: nextStartMs - line.startMs,
      typoTarget: findTypoTarget(flat),
      autocompleteTarget: findAutocompleteTarget(tokens, flat),
    };
  });

  const acCandidates = drafts
    .filter((d) => d.autocompleteTarget !== null && d.availableMs >= 2200)
    .map((d) => d.line.index);
  const autocompleteIndices = pickSpreadIndices(
    acCandidates,
    typing.autocompleteCount,
    new Set(),
  );

  const typoCandidates = drafts
    .filter(
      (d) =>
        d.typoTarget !== null &&
        d.availableMs >= 2400 &&
        !autocompleteIndices.has(d.line.index),
    )
    .map((d) => d.line.index);
  const typoIndices = pickSpreadIndices(
    typoCandidates,
    typing.typoCount,
    autocompleteIndices,
  );

  const lines: ConvertedLine[] = drafts.map((draft) => {
    const { line, dominantColorKey, tokens, flat, endMs } = draft;
    const rng = createRng(hashString(`${line.index}:${line.rawText}`));
    const hasTypo = typoIndices.has(line.index);
    const hasAutocomplete = autocompleteIndices.has(line.index);

    const avgCharMs = (typing.minCharMs + typing.maxCharMs) * 0.5;
    let estimatedMs = flat.length * avgCharMs + 320;
    if (hasTypo) estimatedMs += typing.typoPauseMs + 4 * typing.backspaceMs + 300;
    if (hasAutocomplete) estimatedMs += typing.autocompleteHoldMs;

    const maxBudgetMs = Math.max(800, endMs - line.startMs - typing.lineEndMinPauseMs);
    const timeScale = estimatedMs > maxBudgetMs ? maxBudgetMs / estimatedMs : 1;

    const events: LineEvent[] = [];
    const errorWindows: Array<{ startMs: number; endMs: number }> = [];
    let cursorMs = line.startMs;

    const nextCharDelay = (ch: string): number => {
      const base = typing.minCharMs + rng() * (typing.maxCharMs - typing.minCharMs);
      let extra = 0;
      if (ch === '.') extra = typing.dotPauseMs;
      else if (ch === '(') extra = typing.parenPauseMs;
      return Math.round((base + extra) * timeScale);
    };

    const typoTarget = hasTypo ? draft.typoTarget : null;
    const acTarget = hasAutocomplete ? draft.autocompleteTarget : null;

    for (let i = 0; i < flat.length; i++) {
      const fc = flat[i];

      if (typoTarget && i === typoTarget.startIdx) {
        const wrongSlice = flat.slice(i, i + typoTarget.len);
        for (let w = 0; w < wrongSlice.length; w++) {
          events.push({
            type: 'char',
            atMs: cursorMs,
            ch: makeWrongChar(wrongSlice[w].ch),
            role: wrongSlice[w].role,
            color: wrongSlice[w].color,
            isError: true,
          });
          cursorMs += Math.round((70 + rng() * 35) * timeScale);
        }

        const pauseStart = cursorMs;
        const pauseEnd = cursorMs + Math.round(typing.typoPauseMs * timeScale);
        events.push({
          type: 'error_pause',
          atMs: pauseStart,
          endMs: pauseEnd,
          errorStartIdx: i,
          errorEndIdx: i + wrongSlice.length,
        });
        errorWindows.push({ startMs: pauseStart, endMs: pauseEnd });
        cursorMs = pauseEnd;

        for (let w = 0; w < wrongSlice.length; w++) {
          events.push({
            type: 'backspace',
            atMs: cursorMs,
          });
          cursorMs += Math.round(typing.backspaceMs * timeScale);
        }
      }

      if (acTarget && i === acTarget.triggerCharIdx) {
        const acStart = cursorMs;
        const acEnd = cursorMs + Math.round(typing.autocompleteHoldMs * timeScale);
        events.push({
          type: 'autocomplete',
          atMs: acStart,
          endMs: acEnd,
          anchorCharIdx: i,
          options: getAutocompleteOptions(acTarget.methodName),
        });
        cursorMs = acEnd;

        while (i < acTarget.methodEndIdx && i < flat.length) {
          const acceptedChar = flat[i];
          events.push({
            type: 'char',
            atMs: cursorMs,
            ch: acceptedChar.ch,
            role: acceptedChar.role,
            color: acceptedChar.color,
          });
          cursorMs += Math.round(typing.autocompleteBurstMs * timeScale);
          i += 1;
        }
        i -= 1;
        continue;
      }

      events.push({
        type: 'char',
        atMs: cursorMs,
        ch: fc.ch,
        role: fc.role,
        color: fc.color,
      });
      cursorMs += nextCharDelay(fc.ch);
    }

    return {
      index: line.index,
      stanzaIndex: line.stanzaIndex,
      startMs: line.startMs,
      endMs,
      rawText: line.rawText,
      dominantColorKey,
      dominantColor: palette[dominantColorKey],
      tokens,
      fullText: flat.map((f) => f.ch).join(''),
      events,
      hasTypo,
      hasAutocomplete,
      errorWindows,
    };
  });

  const toasts: ScheduledToast[] = [];
  if (lines.length > 0 && toastConfig.maxCount > 0 && toastConfig.pills.length > 0) {
    const redPill = toastConfig.pills.find((p) => p.tone === 'red') ?? toastConfig.pills[0];
    const thornLine =
      lines.find((l) => l.rawText.toLowerCase().includes('thorn')) ??
      lines.find((l) => l.hasTypo) ??
      lines[Math.min(1, lines.length - 1)];

    if (thornLine) {
      const triggerAt = thornLine.errorWindows[0]?.startMs ?? thornLine.startMs + 650;
      toasts.push({
        pill: redPill,
        startMs: triggerAt,
        endMs: triggerAt + toastConfig.durationMs,
        lineIndex: thornLine.index,
      });
    }

    const otherPills = toastConfig.pills.filter((p) => p !== redPill);
    const desiredExtra = Math.min(toastConfig.maxCount - toasts.length, otherPills.length);
    const candidateLines = lines.filter((l) => l.index !== thornLine?.index && l.index >= 2);
    const pickedExtra = pickSpreadIndices(
      candidateLines.map((l) => l.index),
      desiredExtra,
      new Set(thornLine ? [thornLine.index] : []),
    );

    Array.from(pickedExtra)
      .sort((a, b) => a - b)
      .forEach((lineIdx, i) => {
        const targetLine = lines[lineIdx];
        const pill = otherPills[i % otherPills.length];
        const startMs = targetLine.startMs + 800;
        toasts.push({
          pill,
          startMs,
          endMs: Math.min(totalDurationMs - 400, startMs + toastConfig.durationMs),
          lineIndex: lineIdx,
        });
      });

    toasts.sort((a, b) => a.startMs - b.startMs);
  }

  const glitches: GlitchWindow[] = [];
  for (const line of lines) {
    for (const ew of line.errorWindows) {
      glitches.push({
        startMs: ew.startMs,
        endMs: ew.startMs + 320,
        intensity: 1,
        kind: 'error',
      });
    }
  }
  for (const toast of toasts) {
    if (toast.pill.tone === 'red') {
      glitches.push({
        startMs: toast.startMs,
        endMs: toast.startMs + 260,
        intensity: 0.85,
        kind: 'error',
      });
    }
  }
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].stanzaIndex !== lines[i - 1].stanzaIndex) {
      glitches.push({
        startMs: lines[i].startMs - 80,
        endMs: lines[i].startMs + 130,
        intensity: 0.55,
        kind: 'flicker',
      });
    }
  }

  return {
    lines,
    toasts,
    glitches,
    totalDurationMs,
  };
}

export interface RenderedChar {
  ch: string;
  color: string;
  role: TokenRole;
  isError?: boolean;
}

export interface LineRenderState {
  chars: RenderedChar[];
  cursorColor: string;
  isTypingActive: boolean;
  errorRange: [number, number] | null;
  autocomplete: {
    anchorCharIdx: number;
    options: AutocompleteOption[];
  } | null;
}

export function evaluateLineAtTime(
  line: ConvertedLine,
  tMs: number,
  palette: PaletteConfig,
): LineRenderState {
  const chars: RenderedChar[] = [];
  let cursorColor = line.dominantColor;
  let lastEventMs = line.startMs;
  let errorRange: [number, number] | null = null;
  let autocomplete: LineRenderState['autocomplete'] = null;

  for (const ev of line.events) {
    if (ev.atMs > tMs) {
      break;
    }

    if (ev.type === 'char') {
      chars.push({
        ch: ev.ch,
        color: ev.color,
        role: ev.role,
        isError: ev.isError,
      });
      cursorColor = ev.color;
      lastEventMs = ev.atMs;
    } else if (ev.type === 'backspace') {
      chars.pop();
      lastEventMs = ev.atMs;
    } else if (ev.type === 'error_pause') {
      if (tMs >= ev.atMs && tMs < ev.endMs) {
        errorRange = [ev.errorStartIdx, ev.errorEndIdx];
        cursorColor = palette.roseRed;
      }
    } else if (ev.type === 'autocomplete') {
      if (tMs >= ev.atMs && tMs < ev.endMs) {
        autocomplete = {
          anchorCharIdx: ev.anchorCharIdx,
          options: ev.options,
        };
        cursorColor = palette.moonBlue;
      }
    }
  }

  const isTypingActive = tMs >= line.startMs && tMs - lastEventMs < 180;

  return {
    chars,
    cursorColor,
    isTypingActive,
    errorRange,
    autocomplete,
  };
}
