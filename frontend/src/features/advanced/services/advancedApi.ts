import { api } from '@/lib/api'
import type {
  AdvancedAnalyzeResponse,
  AdvancedSummaryResponse,
  AnalysisRunHistoryItem,
  AnalyticalWorkspaceItem,
  BiDatasetItem,
  DatasetPreviewResponse,
} from '../types'

const WS_STORAGE_KEY = 'aqivo_advanced_workspaces_v1'
const HIST_STORAGE_KEY = 'aqivo_advanced_history_v1'

export const advancedApi = {
  getSummary: () => api.get<AdvancedSummaryResponse>('/analytics-bi/advanced/summary'),
  listDatasets: () => api.get<{ items: BiDatasetItem[] }>('/analytics-bi/datasets'),
  profileDataset: (datasetId: string) =>
    api.post<{ id: string; row_count: number; quality_score: number; profile: Record<string, unknown> }>(
      `/analytics-bi/datasets/${datasetId}/profile`,
      {}
    ),
  previewDataset: (datasetId: string, limit = 50) =>
    api.get<DatasetPreviewResponse>(`/analytics-bi/datasets/${datasetId}/preview`, { limit }),
  runAnalyze: (payload: { dataset_id: string | null; record_type?: string | null }) =>
    api.post<AdvancedAnalyzeResponse>('/analytics-bi/advanced/analyze', payload),
}

export function loadLocalWorkspaces(): AnalyticalWorkspaceItem[] {
  try {
    const raw = localStorage.getItem(WS_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AnalyticalWorkspaceItem[]) : []
  } catch {
    return []
  }
}

export function saveLocalWorkspaces(items: AnalyticalWorkspaceItem[]) {
  try {
    localStorage.setItem(WS_STORAGE_KEY, JSON.stringify(items))
  } catch {
    /* ignore */
  }
}

export function loadLocalHistory(): AnalysisRunHistoryItem[] {
  try {
    const raw = localStorage.getItem(HIST_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AnalysisRunHistoryItem[]) : []
  } catch {
    return []
  }
}

export function appendLocalHistory(item: AnalysisRunHistoryItem) {
  const prev = loadLocalHistory()
  const next = [item, ...prev].slice(0, 50)
  try {
    localStorage.setItem(HIST_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}
