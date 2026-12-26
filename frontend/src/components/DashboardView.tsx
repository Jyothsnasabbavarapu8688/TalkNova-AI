import { useEffect, useState } from 'react';
import {
  Mic,
  Briefcase,
  Presentation,
  CalendarCheck,
  ArrowRight,
  Award,
  Clock,
  TrendingUp,
  Flame,
  BarChart3,
  AlertCircle,
  Activity,
} from 'lucide-react';
import { api, formatDuration, formatModeLabel, scoreTone } from '../lib/api';
import type { AnalyticsSummary, AppRoute, EvaluationRecord, LearningProgress, PracticeMode } from '../types/api';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
  onStartMode: (mode: PracticeMode) => void;
  onOpenReport: (record: EvaluationRecord) => void;
}

export function DashboardView({ onNavigate, onStartMode, onOpenReport }: DashboardViewProps) {
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [learning, setLearning] = useState<LearningProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [a, l] = await Promise.all([api.getAnalytics(), api.getLearningProgress()]);
        if (alive) {
          setAnalytics(a);
          setLearning(l);
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="grid-kpi">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton" style={{ height: 102 }} />
          ))}
        </div>
        <div className="grid-2">
          <div className="skeleton" style={{ height: 220 }} />
          <div className="skeleton" style={{ height: 220 }} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="banner banner-error">
        <AlertCircle size={18} />
        <div>
          <strong>Dashboard unavailable:</strong> {error}
        </div>
      </div>
    );
  }

  const hasData = (analytics?.totalEvaluations || 0) > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Hero Compact Banner */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 18,
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          borderLeft: '3px solid var(--teal)',
        }}
      >
        <div style={{ maxWidth: 620 }}>
          <span className="badge badge-teal" style={{ marginBottom: 10 }}>
            <Activity size={12} /> Speech Intelligence Workspace
          </span>
          <h1 style={{ fontSize: '1.55rem', marginBottom: 6 }}>
            Build clearer, more confident spoken communication
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Record or upload audio to measure fluency, clarity, vocabulary, acoustic delivery, and grammar — paired with structured coaching and progress tracking.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-lg" onClick={() => onNavigate('evaluate')}>
            <Mic size={16} /> New Evaluation
          </button>
          <button className="btn btn-secondary btn-lg" onClick={() => onNavigate('practice')}>
            Explore Practice <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* KPI Row — 100% Real DB Data */}
      <div className="grid-kpi">
        <div className="kpi-card">
          <div className="kpi-label">
            Total Evaluations <BarChart3 size={14} color="var(--teal)" />
          </div>
          <div className="kpi-value">{analytics?.totalEvaluations ?? 0}</div>
          <div className="kpi-meta">
            {hasData ? `Latest: ${analytics?.latestScore}/100` : 'No sessions recorded yet'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Average Score <TrendingUp size={14} color="var(--violet-light)" />
          </div>
          <div className="kpi-value" style={{ color: hasData ? scoreTone(analytics?.avgOverall || 0) : undefined }}>
            {hasData ? `${analytics?.avgOverall}` : '—'}
          </div>
          <div className="kpi-meta">
            {analytics?.scoreDelta !== null && analytics?.scoreDelta !== undefined
              ? `${analytics.scoreDelta >= 0 ? '+' : ''}${analytics.scoreDelta} pts vs previous`
              : 'Out of 100'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Best Score <Award size={14} color="var(--emerald)" />
          </div>
          <div className="kpi-value">{hasData ? `${analytics?.bestScore}` : '—'}</div>
          <div className="kpi-meta">
            {hasData ? `Avg pace: ${analytics?.avgWpm} WPM` : 'Complete first recording'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Speaking Time <Clock size={14} color="var(--amber)" />
          </div>
          <div className="kpi-value">{formatDuration(analytics?.totalSpeakingSeconds || 0)}</div>
          <div className="kpi-meta">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Flame size={13} color="var(--amber)" /> {learning?.currentStreakDays || 0}-day streak
            </span>
          </div>
        </div>
      </div>

      {/* Four Practice Modes Launcher */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ fontSize: '1.05rem' }}>Practice Modes</h2>
          <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('practice')}>
            Open Studio <ArrowRight size={13} />
          </button>
        </div>
        <div className="grid-4">
          <div className="card card-interactive" onClick={() => onNavigate('evaluate')}>
            <div style={{ color: 'var(--teal)', marginBottom: 10 }}><Mic size={20} /></div>
            <h3 style={{ fontSize: '0.94rem', marginBottom: 4 }}>Free Speech Analysis</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              Record or upload any clip for full acoustic and linguistic scoring.
            </p>
          </div>
          <div className="card card-interactive" onClick={() => onStartMode('interview')}>
            <div style={{ color: 'var(--violet-light)', marginBottom: 10 }}><Briefcase size={20} /></div>
            <h3 style={{ fontSize: '0.94rem', marginBottom: 4 }}>Interview Practice</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              HR, Technical, and General questions with separate content feedback.
            </p>
          </div>
          <div className="card card-interactive" onClick={() => onStartMode('presentation')}>
            <div style={{ color: 'var(--amber)', marginBottom: 10 }}><Presentation size={20} /></div>
            <h3 style={{ fontSize: '0.94rem', marginBottom: 4 }}>Presentation Practice</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              Custom or curated topics with duration target and delivery focus.
            </p>
          </div>
          <div className="card card-interactive" onClick={() => onStartMode('daily')}>
            <div style={{ color: 'var(--emerald)', marginBottom: 10 }}><CalendarCheck size={20} /></div>
            <h3 style={{ fontSize: '0.94rem', marginBottom: 4 }}>Daily Speaking</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              Targeted short prompts tailored to your recurring weaknesses.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Evaluations + Top Focus Areas */}
      {hasData ? (
        <div className="grid-asymmetric">
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Pillar Averages</h3>
                <p className="card-desc">Across {analytics?.totalEvaluations} real evaluation(s)</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('analytics')}>
                Analytics
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                { label: 'Fluency', val: analytics?.avgFluency || 0 },
                { label: 'Clarity', val: analytics?.avgClarity || 0 },
                { label: 'Vocabulary', val: analytics?.avgVocabulary || 0 },
                { label: 'Delivery (Audio)', val: analytics?.avgDelivery || 0 },
                { label: 'Grammar', val: analytics?.avgGrammar || 0 },
              ].map((m) => (
                <div key={m.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 5 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{m.label}</span>
                    <strong style={{ color: scoreTone(m.val) }}>{m.val}</strong>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${Math.min(100, m.val)}%`, background: scoreTone(m.val) }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Recent Evaluations</h3>
                <p className="card-desc">Click any session to inspect its complete scorecard</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('history')}>
                View All <ArrowRight size={13} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(analytics?.recentEvaluations || []).slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  onClick={() => onOpenReport(item)}
                  className="card-interactive"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span className="badge badge-neutral">{formatModeLabel(item.practiceMode)}</span>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{item.date}</span>
                    </div>
                    <p
                      style={{
                        fontSize: '0.84rem',
                        color: 'var(--text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.topic ? `${item.topic} — ` : ''}{item.transcript}
                    </p>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <strong style={{ fontSize: '1.1rem', color: scoreTone(item.scores.overall) }}>
                      {item.scores.overall}
                    </strong>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{item.wpm} WPM</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon"><Mic size={24} /></div>
          <h3 style={{ marginBottom: 6 }}>No evaluations recorded yet</h3>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 440, margin: '0 auto 18px' }}>
            Complete your first speech evaluation to unlock real analytics, weakness detection, and personalized practice recommendations.
          </p>
          <button className="btn btn-primary" onClick={() => onNavigate('evaluate')}>
            <Mic size={15} /> Record Your First Speech
          </button>
        </div>
      )}
    </div>
  );
}
