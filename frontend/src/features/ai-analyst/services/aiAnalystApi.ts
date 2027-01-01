import { api } from '@/lib/api'
import type { KnowledgeNote, SavedAnalysisItem, SavedThread } from '../types'

const THREADS_KEY = 'aqivo_ai_analyst_threads_v2'
const SAVED_KEY = 'aqivo_ai_saved_analyses_v1'
const KNOWLEDGE_KEY = 'aqivo_ai_knowledge_notes_v1'
const INSIGHT_STATE_KEY = 'aqivo_ai_insight_states_v1'

export const aiAnalystApi = {
  askSemantic: (question: string) =>
    api.post<any>('/analytics-bi/ai/ask-semantic', { question }),
  askFinancial: (question: string) =>
    api.post<any>('/analytics-intel/ai/ask', { question }),
  executeSql: (sql: string, saveName?: string) =>
    api.post<{ columns: string[]; rows: Array<Record<string, unknown>>; row_count: number; duration_ms: number }>(
      '/analytics-bi/queries/execute',
      { sql, ...(saveName ? { save_name: saveName } : {}) }
    ),
  listSavedQueries: () =>
    api.get<{ items: Array<{ id: string; name: string; sql_text: string; last_duration_ms?: number }> }>(
      '/analytics-bi/queries'
    ),
  listDatasets: () =>
    api.get<{ items: Array<{ id: string; name: string; row_count: number; quality_score: number }> }>(
      '/analytics-bi/datasets'
    ),
  listMetrics: () =>
    api.get<{ items: Array<{ id: string; metric_key: string; name: string; formula?: string; approval_status: string }> }>(
      '/analytics-bi/metrics'
    ),
  getExecutiveOverview: (days = 30) =>
    api.get<{ insights?: any[]; freshness?: { last_record_at?: string | null } }>(
      '/analytics-bi/executive-overview',
      { days }
    ),
}

export function loadThreads(): SavedThread[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY)
    if (raw) return JSON.parse(raw) as SavedThread[]
  } catch {
    /* ignore */
  }
  return [
    {
      id: 'default',
      title: 'Executive Analysis',
      archived: false,
      updatedAt: new Date().toISOString(),
      turns: [],
    },
  ]
}

export function saveThreads(threads: SavedThread[]) {
  try {
    localStorage.setItem(THREADS_KEY, JSON.stringify(threads))
  } catch {
    /* ignore */
  }
}

export function loadSavedAnalyses(): SavedAnalysisItem[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    return raw ? (JSON.parse(raw) as SavedAnalysisItem[]) : []
  } catch {
    return []
  }
}

export function saveSavedAnalyses(items: SavedAnalysisItem[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(items))
  } catch {
    /* ignore */
  }
}

export function loadKnowledgeNotes(): KnowledgeNote[] {
  try {
    const raw = localStorage.getItem(KNOWLEDGE_KEY)
    return raw ? (JSON.parse(raw) as KnowledgeNote[]) : []
  } catch {
    return []
  }
}

export function saveKnowledgeNotes(items: KnowledgeNote[]) {
  try {
    localStorage.setItem(KNOWLEDGE_KEY, JSON.stringify(items))
  } catch {
    /* ignore */
  }
}

export function loadInsightStates(): Record<string, string> {
  try {
    const raw = localStorage.getItem(INSIGHT_STATE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function saveInsightStates(states: Record<string, string>) {
  try {
    localStorage.setItem(INSIGHT_STATE_KEY, JSON.stringify(states))
  } catch {
    /* ignore */
  }
}
