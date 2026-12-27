import type {
  AnalyticsSummary,
  CompareResponse,
  DailyCompletion,
  DailyTopic,
  EvaluationRecord,
  HistoryPagedResponse,
  InterviewQuestion,
  LearningProgress,
  PracticeContext,
  PracticeGoal,
  PresentationTopic,
  SettingsResponse,
  UserPreferences,
} from '../types/api';

// Empty string uses same-origin (Vite dev proxy or reverse-proxied production build).
// Set VITE_API_BASE_URL when frontend and backend are hosted on separate origins.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export const apiUrl = (path: string) => `${API_BASE}${path}`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), init);
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        'Unable to reach the TalkNova AI backend server. It may be waking up or restarting — please try again in a moment.'
      );
    }
    throw err;
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = data.message || data.detail || msg;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{
      status: string;
      database: string;
      app_name: string;
      version: string;
      gemini_configured: boolean;
      whisper_model: string;
    }>('/api/v1/health'),

  uploadAudio: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ status: string; file_id: string; filename: string; file_size_bytes: number }>(
      '/api/v1/upload',
      { method: 'POST', body: formData }
    );
  },

  analyzeSpeech: (payload: {
    fileId: string;
    language: string;
    context?: PracticeContext;
    retainAudio?: boolean;
  }) =>
    request<EvaluationRecord>('/api/v1/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_id: payload.fileId,
        language: payload.language,
        practice_mode: payload.context?.mode || 'free_speech',
        prompt_category: payload.context?.category,
        prompt_text: payload.context?.promptText,
        topic: payload.context?.topic,
        topic_id: payload.context?.topicId,
        target_duration_seconds: payload.context?.targetDurationSeconds,
        expected_keywords: payload.context?.expectedKeywords,
        retain_audio: payload.retainAudio,
      }),
    }),

  getAnalytics: () => request<AnalyticsSummary>('/api/v1/analytics/summary'),

  getLearningProgress: () => request<LearningProgress>('/api/v1/learning/progress'),

  createGoal: (payload: {
    title: string;
    metric: string;
    target_value: number;
    baseline_value?: number | null;
    source?: 'user' | 'recommended';
  }) =>
    request<PracticeGoal>('/api/v1/learning/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateGoalStatus: (goalId: string, status: 'active' | 'achieved' | 'dismissed') =>
    request<PracticeGoal>(`/api/v1/learning/goals/${goalId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  deleteGoal: (goalId: string) =>
    request<{ status: string }>(`/api/v1/learning/goals/${goalId}`, { method: 'DELETE' }),

  getHistoryPaged: (params: {
    search?: string;
    practiceMode?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.practiceMode && params.practiceMode !== 'all') q.set('practice_mode', params.practiceMode);
    if (params.dateFrom) q.set('date_from', params.dateFrom);
    if (params.dateTo) q.set('date_to', params.dateTo);
    if (params.sortBy) q.set('sort_by', params.sortBy);
    q.set('page', String(params.page || 1));
    q.set('page_size', String(params.pageSize || 12));
    return request<HistoryPagedResponse>(`/api/v1/history/paged?${q.toString()}`);
  },

  getEvaluation: (id: string) => request<EvaluationRecord>(`/api/v1/report/${id}`),

  compareEvaluations: (idA: string, idB: string) =>
    request<CompareResponse>(
      `/api/v1/evaluations/compare?id_a=${encodeURIComponent(idA)}&id_b=${encodeURIComponent(idB)}`
    ),

  deleteEvaluation: (id: string) =>
    request<{ status: string; message: string; audio_deleted: boolean }>(`/api/v1/history/${id}`, {
      method: 'DELETE',
    }),

  getInterviewQuestions: (category?: string) =>
    request<{ questions: InterviewQuestion[] }>(
      `/api/v1/practice/interview/questions${category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : ''}`
    ),

  getPresentationTopics: () =>
    request<{ topics: PresentationTopic[] }>('/api/v1/practice/presentation/topics'),

  getDailyTopic: (mode: 'daily' | 'random' = 'daily') =>
    request<{ topic: DailyTopic; streakDays: number; recentCompletions: DailyCompletion[] }>(
      `/api/v1/practice/daily/topic?mode=${mode}`
    ),

  getSettings: () => request<SettingsResponse>('/api/v1/settings'),

  updateSettings: (payload: Partial<UserPreferences>) =>
    request<{ status: string; preferences: UserPreferences }>('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  reportPdfUrl: (id: string) => apiUrl(`/api/v1/report/${id}/pdf`),
  audioUrl: (id: string) => apiUrl(`/api/v1/audio/${id}`),
};

export function formatModeLabel(mode?: string): string {
  switch (mode) {
    case 'interview':
      return 'Interview';
    case 'presentation':
      return 'Presentation';
    case 'daily':
      return 'Daily Practice';
    default:
      return 'Free Speech';
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

export function scoreTone(score: number): string {
  if (score >= 85) return 'var(--teal)';
  if (score >= 70) return 'var(--violet-light)';
  if (score >= 55) return 'var(--amber)';
  return 'var(--rose)';
}
