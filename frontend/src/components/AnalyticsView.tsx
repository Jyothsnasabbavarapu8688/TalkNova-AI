import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { BarChart3, AlertCircle, Mic } from 'lucide-react';
import { api, formatDuration, formatModeLabel, scoreTone } from '../lib/api';
import type { AnalyticsSummary, EvaluationRecord } from '../types/api';

interface AnalyticsViewProps {
  onStartEvaluation: () => void;
  onOpenReport: (record: EvaluationRecord) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0D1526',
  border: '1px solid rgba(148,163,184,0.22)',
  borderRadius: '8px',
  color: '#F1F5F9',
  fontSize: '12px',
};

export function AnalyticsView({ onStartEvaluation, onOpenReport }: AnalyticsViewProps) {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getAnalytics();
        if (alive) setData(res);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to load analytics.');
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="grid-kpi">
          {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 96 }} />)}
        </div>
        <div className="skeleton" style={{ height: 280 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="banner banner-error">
        <AlertCircle size={16} />
        <span>{error}</span>
      </div>
    );
  }

  if (!data || data.totalEvaluations === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon"><BarChart3 size={24} /></div>
        <h3 style={{ marginBottom: 6 }}>No analytics data yet</h3>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 440, margin: '0 auto 18px' }}>
          All charts reflect real database evaluations only. Complete your first speech recording to populate trends and weakness insights.
        </p>
        <button className="btn btn-primary" onClick={onStartEvaluation}>
          <Mic size={15} /> Start First Evaluation
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top KPI Summary */}
      <div className="grid-kpi">
        <div className="kpi-card">
          <div className="kpi-label">Total Evaluations</div>
          <div className="kpi-value">{data.totalEvaluations}</div>
          <div className="kpi-meta">Total time: {formatDuration(data.totalSpeakingSeconds)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Overall</div>
          <div className="kpi-value" style={{ color: scoreTone(data.avgOverall) }}>{data.avgOverall}</div>
          <div className="kpi-meta">Best score: {data.bestScore}/100</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Fluency / Clarity</div>
          <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
            {data.avgFluency} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>/</span> {data.avgClarity}
          </div>
          <div className="kpi-meta">Avg pace: {data.avgWpm} WPM</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Vocab / Delivery</div>
          <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
            {data.avgVocabulary} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>/</span> {data.avgDelivery}
          </div>
          <div className="kpi-meta">Avg fillers: {data.avgFillers} / session</div>
        </div>
      </div>

      {/* Overall Score Trend */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Overall Performance Trend</h3>
            <p className="card-desc">Latest {data.trends.length} session(s) in chronological order</p>
          </div>
        </div>
        <div style={{ width: '100%', height: 260 }}>
          <ResponsiveContainer>
            <AreaChart data={data.trends}>
              <defs>
                <linearGradient id="overallTeal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#14B8A6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
              <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="#64748B" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Area
                type="monotone"
                dataKey="overall"
                name="Overall Score"
                stroke="#14B8A6"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#overallTeal)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Individual Metric Trends */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Individual Metric Trends</h3>
            <p className="card-desc">Fluency, Clarity, Vocabulary, Delivery, and Grammar over time</p>
          </div>
        </div>
        <div style={{ width: '100%', height: 270 }}>
          <ResponsiveContainer>
            <LineChart data={data.trends}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
              <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="#64748B" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="fluency" name="Fluency" stroke="#14B8A6" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="clarity" name="Clarity" stroke="#8B5CF6" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="vocabulary" name="Vocabulary" stroke="#F59E0B" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="delivery" name="Delivery" stroke="#38BDF8" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="grammar" name="Grammar" stroke="#10B981" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          {[
            ['Fluency', '#14B8A6'],
            ['Clarity', '#8B5CF6'],
            ['Vocabulary', '#F59E0B'],
            ['Delivery', '#38BDF8'],
            ['Grammar', '#10B981'],
          ].map(([label, color]) => (
            <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 3, borderRadius: 2, background: color }} /> {label}
            </span>
          ))}
        </div>
      </div>

      {/* Weakness Distribution + Practice Activity */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Weakness Distribution</h3>
              <p className="card-desc">Frequency of recurring communication issues</p>
            </div>
          </div>
          {data.weaknessDistribution.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No recurring weaknesses flagged across your saved evaluations.
            </p>
          ) : (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <BarChart data={data.weaknessDistribution} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis type="number" allowDecimals={false} stroke="#64748B" fontSize={11} />
                  <YAxis type="category" dataKey="label" width={120} stroke="#94A3B8" fontSize={11} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" name="Occurrences" fill="#8B5CF6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Practice Activity (Last 30 Days)</h3>
              <p className="card-desc">Sessions recorded per day</p>
            </div>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.activityHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="label" stroke="#64748B" fontSize={10} interval={4} />
                <YAxis allowDecimals={false} stroke="#64748B" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="sessions" name="Sessions" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Mode Breakdown + Recent Table */}
      <div className="grid-asymmetric">
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Sessions by Practice Mode</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {data.modeBreakdown.map((m) => (
              <div key={m.mode}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 4 }}>
                  <span>{m.label}</span>
                  <strong>{m.count}</strong>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.round((m.count / Math.max(1, data.totalEvaluations)) * 100)}%`,
                      background: 'var(--teal)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Recent Evaluations</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Mode</th>
                  <th>Overall</th>
                  <th>Pace</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.recentEvaluations.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td><span className="badge badge-neutral">{formatModeLabel(r.practiceMode)}</span></td>
                    <td><strong style={{ color: scoreTone(r.scores.overall) }}>{r.scores.overall}</strong></td>
                    <td>{r.wpm} WPM</td>
                    <td>
                      <button className="btn btn-secondary btn-sm" onClick={() => onOpenReport(r)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
