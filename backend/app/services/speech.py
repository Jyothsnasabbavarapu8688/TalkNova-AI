import logging
import os
import shutil
import subprocess
import threading
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from backend.app.config.settings import settings
from backend.app.services.audio_analysis import load_mono_audio

logger = logging.getLogger(__name__)

# Thread-safe cached singleton references
_model_lock = threading.Lock()
_engine_name: Optional[str] = None  # "faster_whisper" | "transformers"
_faster_model = None
asr_pipeline = None
loaded_model_id: Optional[str] = None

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

LANGUAGE_ISO_MAP = {
    "english": "en",
    "en": "en",
    "hindi": "hi",
    "hi": "hi",
    "telugu": "te",
    "te": "te",
    "tamil": "ta",
    "ta": "ta",
    "kannada": "kn",
    "kn": "kn",
}


def _get_container_memory_limit_mb() -> Optional[int]:
    """Reads Linux cgroup v2/v1 container memory limit in MB, if constrained."""
    for cgroup_path in (
        "/sys/fs/cgroup/memory.max",
        "/sys/fs/cgroup/memory/memory.limit_in_bytes",
    ):
        try:
            with open(cgroup_path, "r", encoding="utf-8") as f:
                raw = f.read().strip()
            if not raw or raw == "max":
                continue
            limit_bytes = int(raw)
            # Ignore kernel sentinel values representing "unlimited"
            if limit_bytes > 0 and limit_bytes < (1 << 50):
                return limit_bytes // (1024 * 1024)
        except (OSError, ValueError):
            continue
    return None


def _load_faster_whisper(model_name: str):
    # Reduce OpenMP spin-wait contention on Windows hybrid P/E-core CPUs.
    os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
    short_name = model_name.replace("openai/whisper-", "").strip() or "tiny"
    mem_limit_mb = _get_container_memory_limit_mb()
    cpu_threads = max(1, min(4, (os.cpu_count() or 4)))

    if mem_limit_mb is not None and mem_limit_mb < 1024:
        cpu_threads = 1
        if short_name not in {"tiny", "tiny.en"}:
            logger.warning(
                "Container memory limit is %d MB; using faster-whisper 'tiny' instead of '%s' to prevent OOM crashes.",
                mem_limit_mb,
                short_name,
            )
            short_name = "tiny"

    os.environ.setdefault("OMP_NUM_THREADS", str(cpu_threads))
    from faster_whisper import WhisperModel

    compute_type = (settings.WHISPER_COMPUTE_TYPE or "int8").strip()
    download_root = settings.MODEL_CACHE_DIR if settings.MODEL_CACHE_DIR else None
    if download_root:
        os.makedirs(download_root, exist_ok=True)

    logger.info(
        "Loading faster-whisper model '%s' on CPU (compute_type=%s, threads=%d, mem_limit_mb=%s)...",
        short_name,
        compute_type,
        cpu_threads,
        mem_limit_mb,
    )
    model = WhisperModel(
        short_name,
        device="cpu",
        compute_type=compute_type,
        cpu_threads=cpu_threads,
        download_root=download_root,
    )
    logger.info("faster-whisper model '%s' loaded successfully.", short_name)
    return model, f"faster-whisper/{short_name}"


def _load_transformers_whisper(model_name: str):
    # Prevent transformers from importing TensorFlow (avoids protobuf mismatches when TF is installed globally).
    os.environ.setdefault("USE_TF", "0")
    os.environ.setdefault("TRANSFORMERS_NO_TF", "1")
    os.environ.setdefault("USE_TORCH", "1")
    from transformers import pipeline

    model_id = model_name if model_name.startswith("openai/whisper-") else f"openai/whisper-{model_name}"
    logger.info("Loading Whisper STT model '%s' on CPU (transformers)...", model_id)
    try:
        pipe = pipeline(
            "automatic-speech-recognition",
            model=model_id,
            device="cpu",
            framework="pt",
        )
        logger.info("Whisper STT model '%s' loaded successfully.", model_id)
        return pipe, model_id
    except Exception as exc:
        logger.warning("Failed to load Whisper model '%s': %s", model_id, exc)
        if model_id != "openai/whisper-tiny":
            logger.info("Attempting fallback to openai/whisper-tiny...")
            pipe = pipeline(
                "automatic-speech-recognition",
                model="openai/whisper-tiny",
                device="cpu",
                framework="pt",
            )
            return pipe, "openai/whisper-tiny"
        raise RuntimeError(f"Unable to load speech transcription model: {exc}") from exc


def reset_whisper_cache() -> None:
    """Clears cached Whisper model references (used by benchmarking scripts)."""
    global _engine_name, _faster_model, asr_pipeline, loaded_model_id
    with _model_lock:
        _engine_name = None
        _faster_model = None
        asr_pipeline = None
        loaded_model_id = None


def load_whisper_model():
    """
    Thread-safely initializes and caches the Whisper STT engine once per process.
    Supports WHISPER_ENGINE='auto' (prefers faster-whisper with rollback to transformers),
    'faster_whisper', or 'transformers'.
    """
    global _engine_name, _faster_model, asr_pipeline, loaded_model_id
    if _engine_name == "faster_whisper" and _faster_model is not None:
        return _faster_model
    if _engine_name == "transformers" and asr_pipeline is not None:
        return asr_pipeline

    with _model_lock:
        # Re-check after acquiring lock
        if _engine_name == "faster_whisper" and _faster_model is not None:
            return _faster_model
        if _engine_name == "transformers" and asr_pipeline is not None:
            return asr_pipeline

        model_name = (settings.WHISPER_MODEL_NAME or "tiny").strip()
        engine_pref = (settings.WHISPER_ENGINE or "auto").strip().lower()

        if engine_pref in {"auto", "faster_whisper", "faster-whisper"}:
            try:
                model, mid = _load_faster_whisper(model_name)
                _faster_model = model
                _engine_name = "faster_whisper"
                loaded_model_id = mid
                return _faster_model
            except Exception as fw_exc:
                if engine_pref in {"faster_whisper", "faster-whisper"}:
                    logger.warning("faster-whisper failed (%s); falling back to transformers.", fw_exc)
                else:
                    logger.info("faster-whisper unavailable (%s); using transformers engine.", fw_exc)

        pipe, mid = _load_transformers_whisper(model_name)
        asr_pipeline = pipe
        _engine_name = "transformers"
        loaded_model_id = mid
        return asr_pipeline


def get_active_engine() -> str:
    return _engine_name or settings.WHISPER_ENGINE or "auto"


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
        y, sr = load_mono_audio(filepath, target_sr=16000)
        return float(len(y) / sr) if sr > 0 else 0.0
    except Exception as exc:
        logger.warning("audio duration lookup failed: %s", exc)
        return 0.0


def _format_language_label(detected_raw: str, user_language: Optional[str]) -> str:
    raw = (detected_raw or "unknown").lower().strip()
    resolved = LANGUAGE_DISPLAY_MAP.get(raw, raw.capitalize() if raw and raw != "unknown" else "English")
    if user_language and user_language.lower() != "auto":
        user_lang = LANGUAGE_DISPLAY_MAP.get(user_language.lower(), user_language.capitalize())
        return f"{user_lang} (Selected)"
    return f"{resolved} (Auto)"


def transcribe_audio(
    filepath: str,
    language: Optional[str] = None,
    preloaded_audio: Optional[Tuple[np.ndarray, int]] = None,
) -> Dict[str, Any]:
    """
    Validates audio, runs cached Whisper inference (faster-whisper INT8 or transformers rollback),
    and returns transcript, language label, duration, segment timestamps, model, and engine.
    Accepts preloaded_audio=(y, sr) to eliminate duplicate file decoding.
    """
    if preloaded_audio is not None:
        y, sr = preloaded_audio
    else:
        try:
            y, sr = load_mono_audio(filepath, target_sr=16000)
        except FileNotFoundError:
            raise
        except Exception as exc:
            logger.warning("Audio decode failed for '%s': %s", os.path.basename(filepath), exc)
            raise ValueError("Corrupted or unsupported audio file. Unable to decode waveform.") from exc

    if y is None or len(y) == 0:
        raise ValueError("No audio samples detected in the uploaded file.")

    duration = float(len(y) / sr) if sr > 0 else get_audio_duration(filepath)
    max_amplitude = float(np.max(np.abs(y)))
    if max_amplitude < 0.003:
        raise ValueError("No audible speech detected. The recording appears to be silent.")

    engine_obj = load_whisper_model()
    iso_lang = None
    if language and language.lower() != "auto":
        iso_lang = LANGUAGE_ISO_MAP.get(language.lower(), language.lower()[:2])

    # Path A: faster-whisper (CTranslate2 INT8 CPU)
    if _engine_name == "faster_whisper":
        try:
            transcribe_kwargs: Dict[str, Any] = {
                "language": iso_lang,  # None enables multilingual auto-detection once on the first segment
                "beam_size": 1,
                "best_of": 1,
                "temperature": 0.0,  # Avoids 6x retry fallback spikes on noisy/long CPU audio
                "condition_on_previous_text": False,  # Prevents cross-chunk repetition cascades
                "repetition_penalty": 1.05,
                "no_repeat_ngram_size": 3,  # Guards against greedy repetition loops
                "vad_filter": True,
                "vad_parameters": {"min_silence_duration_ms": 400},
            }
            if iso_lang is None:
                transcribe_kwargs["language_detection_segments"] = 1

            seg_iter, info = engine_obj.transcribe(
                np.asarray(y, dtype=np.float32),
                **transcribe_kwargs,
            )
            segments: List[Dict[str, Any]] = []
            text_parts: List[str] = []
            for seg in seg_iter:
                seg_text = (seg.text or "").strip()
                if seg_text:
                    text_parts.append(seg_text)
                    segments.append({
                        "text": seg_text,
                        "startSec": round(float(seg.start), 2),
                        "endSec": round(float(seg.end), 2),
                    })
            transcript = " ".join(text_parts).strip()
            if not transcript:
                raise ValueError("No speech detected. Whisper could not transcribe any spoken words.")
            detected_lang = getattr(info, "language", "en") or "en"
            return {
                "transcript": transcript,
                "language": _format_language_label(detected_lang, language),
                "duration": round(duration, 2),
                "segments": segments,
                "model": loaded_model_id or f"faster-whisper/{settings.WHISPER_MODEL_NAME}",
                "engine": "faster_whisper",
            }
        except ValueError:
            raise
        except Exception as exc:
            logger.error("faster-whisper inference failed: %s", exc, exc_info=True)
            raise RuntimeError("Speech transcription encountered an internal model error.") from exc

    # Path B: HuggingFace transformers (rollback path)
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
        result = engine_obj(
            {"raw": y, "sampling_rate": sr},
            return_timestamps=True,
            return_language=True,
            generate_kwargs=generate_kwargs,
        )
    except Exception as exc_ts:
        logger.debug("Timestamped Whisper inference failed, retrying standard mode: %s", exc_ts)
        try:
            result = engine_obj(
                {"raw": y, "sampling_rate": sr},
                return_language=True,
                generate_kwargs=generate_kwargs,
            )
        except Exception as exc:
            logger.error("Whisper transcription failed: %s", exc, exc_info=True)
            raise RuntimeError("Speech transcription encountered an internal model error.") from exc

    transcript = str(result.get("text", "")).strip()
    if not transcript:
        raise ValueError("No speech detected. Whisper could not transcribe any spoken words.")

    raw_chunks = result.get("chunks", []) or []
    segments = []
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

    return {
        "transcript": transcript,
        "language": _format_language_label(detected_lang, language),
        "duration": round(duration, 2),
        "segments": segments,
        "model": loaded_model_id or f"openai/whisper-{settings.WHISPER_MODEL_NAME}",
        "engine": "transformers",
    }
