# Code Lyric Studio

Local web studio for generating vertical (`1080×1920`, `30 fps`, H.264 MP4) kinetic code-typing lyric videos powered by **Remotion**, **React**, and **Express**.

Song lyrics are rendered as live TypeScript code inside a tilted 3D neon dark-mode code editor with depth-of-field stacked previous lines, active-line reflection, deliberate typo/autocomplete micro-events, toast alerts, chromatic glitch flickers, film grain, and drifting petals.

---

## Features

- **Audio Track Upload & Auto Duration** (`POST /api/upload-audio`): Drop `.mp3`, `.m4a`, `.wav`, `.ogg`, or `.flac`; duration is probed automatically via `ffprobe`.
- **Three Ways to Author Lyrics & Timing**:
  1. **LRC Editor**: Edit `[mm:ss.t] text` timestamps directly with clickable timestamp chips to seek the preview player.
  2. **Auto Lirik (Hybrid Audio-to-LRC)**:
     - **Offline Whisper** (`faster-whisper` via Python, free, no API key required)
     - **Gemini 2.5 Flash** (via `GEMINI_API_KEY` or UI input)
     - **OpenAI Whisper** (`whisper-1` via `OPENAI_API_KEY` or UI input)
  3. **Tap-Sync**: Play the uploaded audio and tap `Space` / `Enter` as each line is sung, with undo and `±0.1s` fine-tuning.
- **1-Click Render dari Lagu Saja** (`POST /api/auto-render`): Upload an audio track and automatically transcribe vocals into LRC + render the final H.264 MP4.
- **Live 9:16 Preview & Controls**: Real-time `@remotion/player` preview with 4 built-in themes (`Coming Up Roses`, `Midnight Sakura`, `Cyber Thorn`, `Amber Vinyl`), palette colors, editor chrome labels, typing pacing/typo/autocomplete controls, and camera/FX sliders.
- **5s Preview & Full MP4 Export** (`POST /api/render`): Renders deterministic `1080×1920` H.264 MP4 videos with progress polling and direct download.

---

## Prerequisites

- **Node.js** `>= 20`
- **Python** `>= 3.10` (only needed if using **Offline Whisper**)

---

## Setup

```bash
# 1. Install Node dependencies
npm install

# 2. Download Remotion headless browser shell (first time only)
npm run remotion:ensure

# 3. (Optional, for Offline Whisper auto-lyrics) Install Python dependencies
pip install -r server/requirements.txt

# 4. Build frontend bundle for production mode
npm run build
```

Optionally copy `.env.example` to `.env` if you want to configure `PORT`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` via environment variables.

---

## Running

```bash
# Development mode (Vite middleware + Express API)
npm run dev

# Production mode (serves built dist/ + Express API)
npm run build
npm start
```

Open `http://localhost:4173` in your browser.

---

## Project Structure

```text
code-lyric-studio/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── .env.example
├── server/
│   ├── index.ts              # Express server, Remotion render jobs, API routes
│   ├── transcription.ts      # Hybrid transcription router (Local / Gemini / OpenAI)
│   ├── transcribe.py         # Local faster-whisper worker with word-timed splitting
│   └── requirements.txt      # Python dependencies for local transcription
└── src/
    ├── main.tsx
    ├── styles.css
    ├── App.tsx               # 3-column Studio UI & player/render orchestration
    ├── components/
    │   ├── AutoLyricsPanel.tsx
    │   ├── ControlsPanel.tsx
    │   └── TapSyncPanel.tsx
    └── remotion/
        ├── index.ts
        ├── Root.tsx
        ├── CodeLyricComposition.tsx
        ├── convert.ts        # LRC parser, deterministic token & typing timeline builder
        ├── presets.ts        # Theme presets & placeholder sample config/lyrics
        ├── types.ts
        └── components/
            ├── AutocompleteDropdown.tsx
            ├── CodeTokensLine.tsx
            ├── FallingPetals.tsx
            ├── PostEffects.tsx
            ├── ToastPill.tsx
            └── TopEditorChrome.tsx
```

---

## Verification Scripts

```bash
npm run typecheck
npm run build
```
