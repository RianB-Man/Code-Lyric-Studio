import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import wave
from typing import Any, Dict, List, Optional

import numpy as np

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


HALLUCINATION_RE = re.compile(
    r"^[\s\[\]()*♪♫.,!?-]*("
    r"music|instrumental|applause|laughter|silence|"
    r"thanks for watching|thank you for watching|"
    r"subscribe|subtitles by|captions by"
    r")[\s\[\]()*♪♫.,!?-]*$",
    re.IGNORECASE,
)


def emit(event: str, **payload: Any) -> None:
    print(json.dumps({"event": event, **payload}, ensure_ascii=False), flush=True)


def format_lrc_time(ms: int) -> str:
    clamped = max(0, int(ms))
    total_tenths = round(clamped / 100)
    minutes = total_tenths // 600
    rem = total_tenths % 600
    seconds = rem // 10
    tenths = rem % 10
    return f"{minutes:02d}:{seconds:02d}.{tenths}"


def clean_text(text: str) -> str:
    cleaned = text.replace("♪", " ").replace("♫", " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def split_words_into_lines(
    words: List[Dict[str, Any]],
    max_words: int = 11,
    max_chars: int = 58,
    pause_split_sec: float = 0.55,
) -> List[Dict[str, Any]]:
    """Split word-timed tokens into crisp lyric phrases suitable for vertical kinetic typing."""
    lines: List[Dict[str, Any]] = []
    buf: List[Dict[str, Any]] = []
    char_count = 0

    def flush() -> None:
        nonlocal buf, char_count
        if not buf:
            return
        joined = clean_text("".join(w["word"] for w in buf))
        if joined and not HALLUCINATION_RE.match(joined):
            lines.append(
                {
                    "start_ms": max(0, int(round(buf[0]["start"] * 1000))),
                    "end_ms": max(0, int(round(buf[-1]["end"] * 1000))),
                    "text": joined,
                }
            )
        buf = []
        char_count = 0

    for idx, w in enumerate(words):
        token = str(w.get("word", ""))
        if not token.strip():
            continue
        if buf:
            prev_end = float(buf[-1]["end"])
            curr_start = float(w["start"])
            prev_text = str(buf[-1]["word"]).strip()
            gap = curr_start - prev_end
            ends_sentence = prev_text.endswith((".", "!", "?"))
            ends_clause = prev_text.endswith((",", ";", ":"))
            remaining = len(words) - idx
            over_limits = (
                len(buf) >= max_words
                or (char_count + len(token) > max_chars and len(buf) >= 4)
            )
            # Avoid stranding a 1-2 word tail unless followed by a real gap
            if over_limits and remaining <= 2:
                over_limits = False

            if (
                gap >= pause_split_sec
                or (ends_sentence and len(buf) >= 3)
                or (ends_clause and len(buf) >= 5 and remaining > 2)
                or over_limits
            ):
                flush()
        buf.append(w)
        char_count += len(token)

    flush()
    return lines


def segments_to_lrc(raw_segments: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    all_lines: List[Dict[str, Any]] = []
    for seg in raw_segments:
        words = seg.get("words") or []
        if words:
            all_lines.extend(split_words_into_lines(words))
        else:
            text = clean_text(str(seg.get("text", "")))
            if text and not HALLUCINATION_RE.match(text):
                all_lines.append(
                    {
                        "start_ms": max(0, int(round(float(seg["start"]) * 1000))),
                        "end_ms": max(0, int(round(float(seg["end"]) * 1000))),
                        "text": text,
                    }
                )
    return all_lines


def build_lrc_string(lines: List[Dict[str, Any]], stanza_gap_ms: int = 1600) -> str:
    out: List[str] = []
    prev_end_ms: Optional[int] = None
    for line in lines:
        if prev_end_ms is not None and line["start_ms"] - prev_end_ms >= stanza_gap_ms:
            out.append("")
        out.append(f"[{format_lrc_time(line['start_ms'])}] {line['text']}")
        prev_end_ms = line["end_ms"]
    return "\n".join(out)


def load_audio_float32_16k(audio_path: str) -> np.ndarray:
    """Load audio as 16kHz mono float32 numpy array without calling PyAV decode_audio."""
    if audio_path.lower().endswith(".wav"):
        with wave.open(audio_path, "rb") as wf:
            channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            sample_rate = wf.getframerate()
            if sample_rate == 16000 and sample_width == 2:
                raw = wf.readframes(wf.getnframes())
                pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                if channels > 1:
                    pcm = pcm.reshape(-1, channels).mean(axis=1)
                return pcm

    script_dir = os.path.dirname(os.path.abspath(__file__))
    root_dir = os.path.dirname(script_dir)
    ffmpeg_candidates = [
        os.path.join(root_dir, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"),
        os.path.join(root_dir, "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffmpeg"),
        os.path.join(root_dir, "node_modules", "@remotion", "compositor-darwin-arm64", "ffmpeg"),
        "ffmpeg",
    ]
    ffmpeg_bin = next((c for c in ffmpeg_candidates if c == "ffmpeg" or os.path.exists(c)), "ffmpeg")

    fd, tmp_wav = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                audio_path,
                "-vn",
                "-ar",
                "16000",
                "-ac",
                "1",
                "-sample_fmt",
                "s16",
                tmp_wav,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with wave.open(tmp_wav, "rb") as wf:
            raw = wf.readframes(wf.getnframes())
            return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe audio vocals into LRC timestamps.")
    parser.add_argument("--audio", required=True, help="Path to audio file (prefer 16kHz mono wav)")
    parser.add_argument("--model", default="small", choices=["tiny", "base", "small", "medium"])
    parser.add_argument("--language", default="auto", help="ISO language code or 'auto'")
    parser.add_argument("--prompt", default="", help="Optional hint / song context prompt")
    parser.add_argument("--duration", type=float, default=0.0, help="Known audio duration in seconds")
    args = parser.parse_args()

    if not os.path.exists(args.audio):
        emit("error", message=f"Audio file not found: {args.audio}")
        return 1

    try:
        from faster_whisper import WhisperModel
    except Exception as exc:
        emit("error", message=f"faster-whisper not installed: {exc}")
        return 1

    emit("progress", progress=8, stage=f"Loading Whisper '{args.model}' model (first run downloads weights)...")
    model = WhisperModel(args.model, device="cpu", compute_type="int8")

    emit("progress", progress=20, stage="Decoding audio to 16kHz mono waveform...")
    audio_data = load_audio_float32_16k(args.audio)

    emit("progress", progress=25, stage="Listening to song vocals & aligning timestamps...")
    lang = None if args.language in ("", "auto") else args.language
    initial_prompt = args.prompt.strip() or "Song lyrics transcription with natural line phrasing."

    segments_iter, info = model.transcribe(
        audio_data,
        language=lang,
        beam_size=5,
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400, "speech_pad_ms": 200},
        condition_on_previous_text=False,
        no_speech_threshold=0.6,
        compression_ratio_threshold=2.2,
        initial_prompt=initial_prompt,
    )

    total_dur = args.duration if args.duration > 0 else float(getattr(info, "duration", 0.0) or 0.0)
    raw_segments: List[Dict[str, Any]] = []

    for seg in segments_iter:
        words = []
        if seg.words:
            for w in seg.words:
                words.append({"word": w.word, "start": float(w.start), "end": float(w.end)})
        raw_segments.append(
            {
                "start": float(seg.start),
                "end": float(seg.end),
                "text": seg.text,
                "words": words,
            }
        )
        if total_dur > 0:
            pct = 25 + int(min(1.0, float(seg.end) / total_dur) * 68)
            emit("progress", progress=pct, stage=f"Transcribing audio ({int(seg.end)}s / {int(total_dur)}s)...")

    # Fallback retry without VAD if music accompaniment masked vocals under strict VAD
    if not raw_segments:
        emit("progress", progress=60, stage="Retrying without VAD filter for quiet/mixed vocals...")
        segments_iter, _ = model.transcribe(
            audio_data,
            language=lang,
            beam_size=5,
            word_timestamps=True,
            vad_filter=False,
            condition_on_previous_text=False,
            no_speech_threshold=0.75,
            initial_prompt=initial_prompt,
        )
        for seg in segments_iter:
            words = []
            if seg.words:
                for w in seg.words:
                    words.append({"word": w.word, "start": float(w.start), "end": float(w.end)})
            raw_segments.append(
                {
                    "start": float(seg.start),
                    "end": float(seg.end),
                    "text": seg.text,
                    "words": words,
                }
            )

    lines = segments_to_lrc(raw_segments)
    lrc = build_lrc_string(lines)
    emit(
        "done",
        progress=100,
        lrc=lrc,
        lineCount=len(lines),
        detectedLanguage=getattr(info, "language", lang or "unknown"),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
