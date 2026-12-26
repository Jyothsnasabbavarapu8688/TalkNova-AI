import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  FileAudio,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  X,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { api, formatModeLabel } from '../lib/api';
import type { EvaluationRecord, PracticeContext } from '../types/api';

interface EvaluationViewProps {
  context?: PracticeContext | null;
  defaultLanguage?: string;
  defaultRetainAudio?: boolean;
  onClearContext?: () => void;
  onComplete: (record: EvaluationRecord) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const SUPPORTED_EXTS = ['.wav', '.mp3', '.m4a', '.ogg', '.webm'];
const MAX_SIZE_BYTES = 20 * 1024 * 1024;

export function EvaluationView({
  context,
  defaultLanguage = 'auto',
  defaultRetainAudio = true,
  onClearContext,
  onComplete,
  onNotify,
}: EvaluationViewProps) {
  const [inputMode, setInputMode] = useState<'record' | 'upload'>('record');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState(defaultLanguage);
  const [retainAudio, setRetainAudio] = useState(defaultRetainAudio);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'analyzing' | 'done'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const submitLockRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  useEffect(() => {
    setRetainAudio(defaultRetainAudio);
  }, [defaultRetainAudio]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (elapsedTimerRef.current) window.clearInterval(elapsedTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const validateAndAttach = (file: File) => {
    setError(null);
    if (file.size === 0) {
      setError('The selected audio file is empty.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setError('File exceeds the 20MB maximum upload limit.');
      return;
    }
    if (file.name.length > 100) {
      setError('Filename exceeds the 100-character limit.');
      return;
    }
    const dot = file.name.lastIndexOf('.');
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
    if (!SUPPORTED_EXTS.includes(ext)) {
      setError(`Unsupported format '${ext || 'unknown'}'. Use WAV, MP3, M4A, OGG, or WEBM.`);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const stopMeter = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  const startRecording = async () => {
    setError(null);
    chunksRef.current = [];
    setRecordSeconds(0);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Your browser does not support microphone recording. Try uploading an audio file.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType =
        MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      // Live microphone RMS level meter via Web Audio API
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const src = ctx.createMediaStreamSource(stream);
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          setMicLevel(Math.min(1, Math.sqrt(sum / data.length) * 3.8));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // Optional meter — recording still works if AudioContext is unavailable
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stopMeter();
        stream.getTracks().forEach((t) => t.stop());
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const ext = resolvedMime.includes('ogg')
          ? '.ogg'
          : resolvedMime.includes('mp4') || resolvedMime.includes('m4a')
          ? '.m4a'
          : '.webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        const file = new File([blob], `recording_${Date.now()}${ext}`, { type: resolvedMime });
        validateAndAttach(file);
      };

      recorder.start();
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone access denied. Please enable permissions in your browser or upload a file.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runAnalysis = async () => {
    if (!selectedFile || submitLockRef.current || processing || isRecording) return;
    submitLockRef.current = true;
    setError(null);
    setProcessing(true);
    setElapsedSec(0);
    setPhase('uploading');
    const startedAt = Date.now();
    elapsedTimerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    try {
      const uploadRes = await api.uploadAudio(selectedFile);
      setPhase('analyzing');
      const result = await api.analyzeSpeech({
        fileId: uploadRes.file_id,
        language,
        context: context || undefined,
        retainAudio,
      });
      setPhase('done');
      const totalSec = result.timings?.totalMs ? ` in ${(result.timings.totalMs / 1000).toFixed(1)}s` : '';
      onNotify('success', `Speech evaluation complete${totalSec}.`);
      onComplete(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech evaluation failed.';
      setError(msg);
      onNotify('error', msg);
      setPhase('idle');
    } finally {
      if (elapsedTimerRef.current) {
        window.clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
      submitLockRef.current = false;
      setProcessing(false);
    }
  };

  const formatTimer = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const targetSec = context?.targetDurationSeconds;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Optional Practice Mode Prompt Banner */}
      {context && (
        <div
          className="card"
          style={{
            borderColor: 'var(--violet-border)',
            borderLeft: '3px solid var(--violet)',
            background: 'var(--bg-surface)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                <span className="badge badge-violet">{formatModeLabel(context.mode)}</span>
                {context.category && <span className="badge badge-neutral">{context.category}</span>}
                {targetSec && (
                  <span className="badge badge-teal">
                    <Clock size={11} /> Target: {targetSec}s
                  </span>
                )}
              </div>
              {context.topic && <h3 style={{ fontSize: '1.02rem', marginBottom: 4 }}>{context.topic}</h3>}
              {context.promptText && (
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>{context.promptText}</p>
              )}
            </div>
            {onClearContext && (
              <button className="btn btn-ghost btn-sm" onClick={onClearContext} title="Switch to Free Speech">
                <X size={15} /> Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Studio Card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
          <div>
            <h2 style={{ fontSize: '1.2rem' }}>
              {context ? `${formatModeLabel(context.mode)} Studio` : 'Free Speech Evaluation'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              Capture live speech or upload WAV, MP3, M4A, OGG, or WEBM (up to 20MB).
            </p>
          </div>
          <div className="tabs">
            <button
              className={`tab ${inputMode === 'record' ? 'active' : ''}`}
              onClick={() => setInputMode('record')}
              disabled={isRecording || processing}
            >
              <Mic size={14} /> Record
            </button>
            <button
              className={`tab ${inputMode === 'upload' ? 'active' : ''}`}
              onClick={() => setInputMode('upload')}
              disabled={isRecording || processing}
            >
              <Upload size={14} /> Upload
            </button>
          </div>
        </div>

        {/* Record Tab */}
        {inputMode === 'record' && (
          <div style={{ textAlign: 'center', padding: '26px 16px', background: 'var(--bg-base)', borderRadius: 14, border: '1px solid var(--border)' }}>
            <div
              className={isRecording ? 'recording-pulse' : ''}
              style={{
                width: 82,
                height: 82,
                borderRadius: '50%',
                margin: '0 auto 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: isRecording ? 'var(--rose-soft)' : 'var(--teal-soft)',
                color: isRecording ? 'var(--rose)' : 'var(--teal)',
                border: `1px solid ${isRecording ? 'rgba(244,63,94,0.4)' : 'var(--teal-border)'}`,
              }}
            >
              <Mic size={32} />
            </div>

            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.7rem', fontWeight: 700, marginBottom: 4 }}>
              {formatTimer(recordSeconds)}
              {targetSec && isRecording && (
                <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: 500 }}> / {formatTimer(targetSec)}</span>
              )}
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginBottom: 16 }}>
              {isRecording ? 'Recording live audio — click Stop when finished.' : 'Speak naturally for 20–90 seconds for best acoustic insights.'}
            </p>

            {/* Real Web Audio level bars */}
            {isRecording && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 5, height: 28, marginBottom: 18 }}>
                {Array.from({ length: 14 }).map((_, i) => {
                  const weight = 1 - Math.abs(i - 6.5) / 8;
                  const h = Math.max(4, Math.round(micLevel * 28 * weight + 4));
                  return (
                    <div
                      key={i}
                      style={{
                        width: 4,
                        height: `${h}px`,
                        borderRadius: 4,
                        background: micLevel > 0.72 ? 'var(--rose)' : 'var(--teal)',
                        transition: 'height 0.08s ease',
                      }}
                    />
                  );
                })}
              </div>
            )}

            <button
              className={`btn btn-lg ${isRecording ? 'btn-danger' : 'btn-primary'}`}
              onClick={isRecording ? stopRecording : startRecording}
              disabled={processing}
            >
              {isRecording ? (
                <><Square size={15} /> Stop Recording</>
              ) : (
                <><Mic size={16} /> Start Recording</>
              )}
            </button>
          </div>
        )}

        {/* Upload Tab */}
        {inputMode === 'upload' && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) validateAndAttach(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            style={{
              padding: '44px 20px',
              textAlign: 'center',
              borderRadius: 14,
              border: `2px dashed ${dragActive ? 'var(--teal)' : 'var(--border-strong)'}`,
              background: dragActive ? 'var(--teal-soft)' : 'var(--bg-base)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".wav,.mp3,.m4a,.ogg,.webm"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) validateAndAttach(f);
              }}
            />
            <div className="empty-icon" style={{ marginBottom: 10 }}>
              <Upload size={22} />
            </div>
            <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>Drop your audio file here</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginBottom: 12 }}>
              or click to browse from your device (Max 20MB)
            </p>
            <span className="badge badge-neutral">WAV · MP3 · M4A · OGG · WEBM</span>
          </div>
        )}

        {error && (
          <div className="banner banner-error" style={{ marginTop: 16 }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Audio Preview */}
        {selectedFile && previewUrl && (
          <div
            style={{
              marginTop: 18,
              padding: 16,
              borderRadius: 12,
              background: 'var(--bg-base)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--teal-soft)', color: 'var(--teal)' }}>
                  <FileAudio size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedFile.name}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {(selectedFile.size / (1024 * 1024) >= 1
                      ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                      : `${Math.max(1, Math.round(selectedFile.size / 1024))} KB`)} · Ready to analyze
                  </div>
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={clearSelection} disabled={processing}>
                Remove
              </button>
            </div>
            <audio src={previewUrl} controls style={{ width: '100%', height: 36 }} />
          </div>
        )}

        {/* Evaluation Options */}
        <div className="grid-2" style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
          <div>
            <label className="field-label" htmlFor="eval-lang">Transcription Language</label>
            <select
              id="eval-lang"
              className="select"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              disabled={processing}
            >
              <option value="auto">Auto Detect (Default)</option>
              <option value="english">English</option>
              <option value="hindi">Hindi</option>
              <option value="telugu">Telugu</option>
              <option value="tamil">Tamil</option>
              <option value="kannada">Kannada</option>
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-base)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={retainAudio}
                onChange={(e) => setRetainAudio(e.target.checked)}
                disabled={processing}
              />
              <ShieldCheck size={16} color="var(--teal)" />
              <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Retain audio for playback in history
              </span>
            </label>
          </div>
        </div>

        {/* Pipeline Status & CTA */}
        <div style={{ marginTop: 22, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {phase === 'uploading' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--teal)' }}>
                <Loader2 size={14} className="spin" /> Uploading audio ({elapsedSec}s)...
              </span>
            )}
            {phase === 'analyzing' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--violet-light)' }}>
                <Loader2 size={14} className="spin" /> Decoding, transcribing, scoring &amp; coaching ({elapsedSec}s elapsed)...
              </span>
            )}
            {phase === 'done' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--teal)' }}>
                <CheckCircle2 size={14} /> Evaluation saved!
              </span>
            )}
            {phase === 'idle' && 'Uses deterministic acoustic/linguistic metrics + AI coaching.'}
          </div>

          <button
            className="btn btn-primary btn-lg"
            disabled={!selectedFile || processing || isRecording}
            onClick={runAnalysis}
          >
            {processing ? (
              <><Loader2 size={16} className="spin" /> Analyzing Speech...</>
            ) : (
              <><Sparkles size={16} /> Analyze Speech</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
