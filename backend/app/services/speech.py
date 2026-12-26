import logging
import os
import shutil
import subprocess
from typing import Any, Dict, List
import numpy as np
from backend.app.config.settings import settings
from backend.app.services.audio_analysis import _load_mono_audio

logger = logging.getLogger(__name__)

# Cached global pipeline instance
asr_pipeline = None
loaded_model_id: str | None = None

LANGUAGE_DISPLAY_MAP = {
    "en": "English",
    "english": "English",
    "hi": "Hindi",
    "hindi": "Hindi",
    "te": "Telugu",
    "telugu": "Telugu",
    "ta": "Tamil",
    "tamil": "Tamil",
    "kn": "Kannada",
    "kannada": "Kannada",
}


def load_whisper_model():
    """
    Lazily initializes and caches the Whisper ASR pipeline on CPU.
    Falls back cleanly from larger configured models to whisper-tiny if needed.
    """
    global asr_pipeline, loaded_model_id
    if asr_pipeline is not None:
        return asr_pipeline

    # Prevent transformers from importing TensorFlow (avoids protobuf mismatches when TF is installed globally).
    os.environ.setdefault("USE_TF", "0")
    os.environ.setdefault("TRANSFORMERS_NO_TF", "1")
    os.environ.setdefault("USE_TORCH", "1")
    from transformers import pipeline

    model_name = (settings.WHISPER_MODEL_NAME or "tiny").strip()
    model_id = model_name if model_name.startswith("openai/whisper-") else f"openai/whisper-{model_name}"

    logger.info("Loading Whisper STT model '%s' on CPU...", model_id)
    try:
        asr_pipeline = pipeline(
            "automatic-speech-recognition",
            model=model_id,
            device="cpu",
            framework="pt",
        )
        loaded_model_id = model_id
        logger.info("Whisper STT model '%s' loaded successfully.", model_id)
        return asr_pipeline
    except Exception as exc:
        logger.warning("Failed to load Whisper model '%s': %s", model_id, exc)
        if model_id != "openai/whisper-tiny":
            logger.info("Attempting fallback to openai/whisper-tiny...")
            asr_pipeline = pipeline(
                "automatic-speech-recognition",
                model="openai/whisper-tiny",
                device="cpu",
                framework="pt",
            )
            loaded_model_id = "openai/whisper-tiny"
            return asr_pipeline
        raise RuntimeError(f"Unable to load speech transcription model: {exc}") from exc


def get_audio_duration(filepath: str) -> float:
    ffprobe_path = shutil.which("ffprobe")
    if ffprobe_path:
        try:
            cmd = [
                ffprobe_path,
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                filepath,
            ]
            result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
            val = float(result.stdout.strip())
            if val > 0:
                return val
        except Exception as exc:
            logger.debug("ffprobe duration lookup failed: %s", exc)

    try:
        import soundfile as sf
        info = sf.info(filepath)
        if info.duration > 0:
            return float(info.duration)
    except Exception as exc:
        logger.debug("soundfile duration lookup failed: %s", exc)

    try:
        y, sr = _load_mono_audio(filepath, target_sr=16000)
        return float(len(y) / sr) if sr > 0 else 0.0
    except Exception as exc:
        logger.warning("audio duration lookup failed: %s", exc)
        return 0.0


def transcribe_audio(filepath: str, language: str | None = None) -> Dict[str, Any]:
    """
    Validates audio, runs Whisper inference with chunk timestamps when supported,
    and returns transcript, language label, duration, and segment metadata.
    """
    if not os.path.exists(filepath):
        raise FileNotFoundError(f"Audio file not found: {filepath}")

    if os.path.getsize(filepath) == 0:
        raise ValueError("Empty audio file. Please upload or record valid speech.")

    try:
        y, sr = _load_mono_audio(filepath, target_sr=16000)
    except Exception as exc:
        logger.warning("Audio decode failed for '%s': %s", filepath, exc)
        raise ValueError("Corrupted or unsupported audio file. Unable to decode waveform.") from exc

    if len(y) == 0:
        raise ValueError("No audio samples detected in the uploaded file.")

    duration = float(len(y) / sr) if sr > 0 else get_audio_duration(filepath)
    max_amplitude = float(np.max(np.abs(y)))
    if max_amplitude < 0.003:
        raise ValueError("No audible speech detected. The recording appears to be silent.")

    pipe = load_whisper_model()

    generate_kwargs: dict[str, Any] = {}
    if language and language.lower() != "auto":
        mapped = {
            "english": "english",
            "hindi": "hindi",
            "telugu": "telugu",
            "tamil": "tamil",
            "kannada": "kannada",
        }.get(language.lower(), language.lower())
        generate_kwargs["language"] = mapped

    try:
        # Pass pre-decoded 16kHz mono float32 waveform so Whisper does not require ffmpeg for WAV/FLAC/OGG.
        audio_input = {"raw": y, "sampling_rate": sr}
        result = pipe(
            audio_input,
            return_timestamps=True,
            return_language=True,
            generate_kwargs=generate_kwargs,
        )
    except Exception as exc_ts:
        logger.debug("Timestamped Whisper inference failed, retrying standard mode: %s", exc_ts)
        try:
            result = pipe(
                {"raw": y, "sampling_rate": sr},
                return_language=True,
                generate_kwargs=generate_kwargs,
            )
        except Exception as exc:
            logger.error("Whisper transcription failed on '%s': %s", filepath, exc, exc_info=True)
            raise RuntimeError("Speech transcription encountered an internal model error.") from exc

    transcript = str(result.get("text", "")).strip()
    if not transcript:
        raise ValueError("No speech detected. Whisper could not transcribe any spoken words.")

    # Format segment chunks cleanly for pause/pronunciation inspection
    raw_chunks = result.get("chunks", []) or []
    segments: List[Dict[str, Any]] = []
    detected_lang = str(result.get("language", "") or "unknown")
    for ch in raw_chunks:
        if not isinstance(ch, dict):
            continue
        if detected_lang == "unknown" and ch.get("language"):
            detected_lang = str(ch["language"])
        ts = ch.get("timestamp")
        start_s = float(ts[0]) if isinstance(ts, (list, tuple)) and len(ts) >= 1 and ts[0] is not None else None
        end_s = float(ts[1]) if isinstance(ts, (list, tuple)) and len(ts) >= 2 and ts[1] is not None else None
        text_seg = str(ch.get("text", "")).strip()
        if text_seg:
            segments.append({"text": text_seg, "startSec": start_s, "endSec": end_s})

    raw_lang = detected_lang.lower().strip()
    resolved = LANGUAGE_DISPLAY_MAP.get(raw_lang, raw_lang.capitalize() if raw_lang and raw_lang != "unknown" else "English")
    if language and language.lower() != "auto":
        user_lang = LANGUAGE_DISPLAY_MAP.get(language.lower(), language.capitalize())
        formatted_lang = f"{user_lang} (Selected)"
    else:
        formatted_lang = f"{resolved} (Auto)"

    return {
        "transcript": transcript,
        "language": formatted_lang,
        "duration": round(duration, 2),
        "segments": segments,
        "model": loaded_model_id or f"openai/whisper-{settings.WHISPER_MODEL_NAME}",
    }
