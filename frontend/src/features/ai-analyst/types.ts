export type AiAnalystTab =
  | 'home'
  | 'chat'
  | 'history'
  | 'saved'
  | 'insights'
  | 'reports'
  | 'queries'
  | 'knowledge'
  | 'settings'

export interface AiTurn {
  id: string
  question: string
  timestamp: string
  answer: string
  factual_observation?: string
  recommendations?: string[]
  governed_metrics_used?: string[]
  query_trace?: {
    source_table: string
    records_evaluated: number
    deterministic: boolean
  }
  executed_sql?: string
  latency_ms?: number
  chart_rows?: Array<{ label: string; value: number }>
  feedback?: 'up' | 'down' | null
  error?: string | null
}

export interface SavedThread {
  id: string
  title: string
  archived?: boolean
  updatedAt: string
  turns: AiTurn[]
}

export interface SavedAnalysisItem {
  id: string
  name: string
  itemType: 'QUERY' | 'INSIGHT' | 'CONVERSATION_TURN'
  questionOrSql: string
  snapshotSummary: string
  createdAt: string
}

export interface InsightItem {
  id: string
  type: string
  severity: string
  title: string
  evidence: string
  suggested_action: string
  route?: string
  status?: 'NEW' | 'REVIEWED' | 'SAVED' | 'DISMISSED' | 'ARCHIVED'
}

export interface KnowledgeNote {
  id: string
  category: string
  term: string
  definition: string
  updatedAt: string
}
