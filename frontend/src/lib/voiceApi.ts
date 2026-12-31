import { api } from '@/lib/api'

export interface VoiceKpis {
  total_calls: number
  inbound_calls?: number
  outbound_calls?: number
  connected_calls: number
  completed_calls?: number
  missed_calls?: number
  failed_calls?: number
  abandoned_calls?: number
  transferred_calls?: number
  active_agents: number
  avg_duration_sec?: number
  avg_llm_ttft_ms: number
  avg_stt_latency_ms?: number
  avg_tts_ttfa_ms?: number
  ai_resolution_rate?: number
  human_transfer_rate?: number
  call_completion_rate?: number
  campaign_success_rate?: number
  billable_minutes: number
  customer_charge_usd: number
  provider_cost_usd: number
  cost_per_call_usd?: number
  cost_per_minute_usd?: number
}

export interface VoiceLanguageItem {
  code: string
  name: string
  country: string
  production_ready: boolean
}

export interface VoiceCallSession {
  id: string
  direction: string
  caller_number?: string
  destination_number?: string
  provider_name: string
  status: string
  llm_ttft_ms?: number
  duration_seconds?: number
  started_at?: string
  agent_id?: string
  language?: string
  ai_summary?: string
}

export interface VoiceAnalyticsResponse {
  kpis: VoiceKpis
  trends?: {
    by_day: Array<{ date: string; total: number; inbound: number; outbound: number; completed: number; missed: number; failed: number }>
    by_hour: Array<{ hour: string; count: number }>
    by_location: Array<{ country: string; count: number }>
  }
  duration_distribution?: Array<{ bucket: string; count: number }>
  agent_performance?: Array<{
    agent_id: string
    agent_name: string
    calls: number
    completed: number
    transferred: number
    failed: number
    resolution_rate: number
    avg_duration_sec: number
    avg_latency_ms: number
  }>
  sentiment_distribution?: Array<{ sentiment: string; count: number }>
  intent_distribution?: Array<{ intent: string; count: number }>
  faqs?: Array<{ question: string; count: number }>
  common_issues?: Array<{ issue: string; count: number }>
  provider_performance?: Array<{ provider_name: string; calls: number; failed: number; failure_rate: number; avg_latency_ms: number }>
  ai_insights?: {
    observations: Array<{ kind: string; title: string; detail: string }>
    predictions: Array<{ kind: string; title: string; detail: string; basis?: string }>
  }
  languages: VoiceLanguageItem[]
  recent_calls: VoiceCallSession[]
}

export interface VoiceAgent {
  id: string
  name: string
  description?: string
  status: string
  language: string
  voice_name?: string
  voice_provider?: string
  llm_provider?: string
  llm_model?: string
  system_prompt?: string
  greeting?: string
  published_version?: number
  updated_at?: string
}

export interface VoiceOverviewResponse {
  period: {
    days: number
    start_date: string
    end_date: string
    prev_start_date: string
    prev_end_date: string
    generated_at: string
  }
  permissions: {
    can_manage_agents: boolean
    can_view_billing: boolean
    can_configure_providers: boolean
    can_view_unmasked_numbers: boolean
  }
  kpis: {
    total_calls: number
    prev_total_calls: number
    total_calls_delta_pct: number | null
    answered_calls: number
    answer_rate_pct: number
    prev_answer_rate_pct: number
    answer_rate_delta_pct: number | null
    ai_resolution_rate_pct: number
    eligible_conversations: number
    ai_resolved_calls: number
    prev_ai_resolution_rate_pct: number
    ai_resolution_delta_pct: number | null
    avg_duration_sec: number
    total_connected_seconds: number
    prev_avg_duration_sec: number
    avg_duration_delta_pct: number | null
    human_transfers: number
    transfer_rate_pct: number
    successful_transfers: number
    failed_transfers: number
    estimated_usage_cost: {
      total_usd: number
      prev_total_usd: number
      delta_pct: number | null
      telephony_usd: number
      stt_usd: number
      llm_usd: number
      tts_usd: number
      currency: string
      is_estimated: boolean
    }
  }
  call_activity: {
    granularity: 'hourly' | 'daily' | 'weekly'
    series: Array<{ bucket: string; label: string; inbound: number; outbound: number; answered: number; failed: number }>
  }
  call_outcomes: Array<{ outcome: string; label: string; count: number; percentage: number }>
  live_operations: {
    active_calls: number
    agents_handling: number
    waiting_calls: number
    max_concurrent_calls: number
    recent_events: Array<{ id: string; call_session_id: string; event_type: string; created_at: string | null }>
  }
  agents: {
    items: Array<{
      id: string
      name: string
      status: string
      phone_number: string | null
      language: string
      calls_handled: number
      resolution_rate: number | null
      last_activity: string | null
    }>
    total: number
    page: number
    page_size: number
  }
  recent_calls: {
    items: Array<{
      id: string
      caller_masked: string
      recipient_masked: string
      direction: string
      agent_id: string | null
      agent_name: string
      phone_number: string
      status: string
      duration_seconds: number
      started_at: string | null
      outcome: string
      ai_summary: string
      intent: string
    }>
    total: number
    page: number
    page_size: number
  }
  recent_conversations: Array<{
    id: string
    call_id: string
    contact_masked: string
    agent_name: string
    date: string | null
    duration_seconds: number
    ai_summary: string | null
    detected_intent: string | null
    outcome: string
  }>
  usage_summary: {
    billable_minutes: number
    calls_processed: number
    llm_tokens: number
    storage_mb_used: number
    included_minutes: number
    monthly_spend_limit_usd: number
    utilization_pct: number
    currency: string
    plan_tier: string
  }
  provider_health: Array<{
    component: string
    provider_name: string
    status: 'OPERATIONAL' | 'DEGRADED' | 'DISCONNECTED' | 'UNKNOWN'
    last_tested_at: string | null
  }>
  alerts: Array<{
    id: string
    severity: 'CRITICAL' | 'WARNING' | 'INFORMATION'
    description: string
    timestamp: string
    resource_type: string
    resource_id: string
    action_path: string
  }>
}

export const voiceApi = {
  getOverview: (params?: {
    days?: number
    start_date?: string
    end_date?: string
    agent_id?: string
    granularity?: 'hourly' | 'daily' | 'weekly'
    status?: string
    direction?: string
    q?: string
    agent_status?: string
    agent_q?: string
    agents_page?: number
    calls_page?: number
    page_size?: number
  }) => {
    const qs = new URLSearchParams()
    if (params?.days) qs.set('days', String(params.days))
    if (params?.start_date) qs.set('start_date', params.start_date)
    if (params?.end_date) qs.set('end_date', params.end_date)
    if (params?.agent_id) qs.set('agent_id', params.agent_id)
    if (params?.granularity) qs.set('granularity', params.granularity)
    if (params?.status) qs.set('status', params.status)
    if (params?.direction) qs.set('direction', params.direction)
    if (params?.q) qs.set('q', params.q)
    if (params?.agent_status) qs.set('agent_status', params.agent_status)
    if (params?.agent_q) qs.set('agent_q', params.agent_q)
    if (params?.agents_page) qs.set('agents_page', String(params.agents_page))
    if (params?.calls_page) qs.set('calls_page', String(params.calls_page))
    if (params?.page_size) qs.set('page_size', String(params.page_size))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get<VoiceOverviewResponse>(`/voice/overview${suffix}`)
  },
  getAnalytics: (params?: {
    days?: number
    start_date?: string
    end_date?: string
    agent_id?: string
    direction?: string
    status?: string
    provider?: string
  }) => {
    const qs = new URLSearchParams()
    if (params?.days) qs.set('days', String(params.days))
    if (params?.start_date) qs.set('start_date', params.start_date)
    if (params?.end_date) qs.set('end_date', params.end_date)
    if (params?.agent_id) qs.set('agent_id', params.agent_id)
    if (params?.direction) qs.set('direction', params.direction)
    if (params?.status) qs.set('status', params.status)
    if (params?.provider) qs.set('provider', params.provider)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get<VoiceAnalyticsResponse>(`/voice/analytics${suffix}`)
  },
  listAgents: () => api.get<{ items: VoiceAgent[] }>('/voice/agents'),
  createAgent: (payload: Record<string, unknown>) => api.post<VoiceAgent>('/voice/agents', payload),
  updateAgent: (id: string, payload: Record<string, unknown>) => api.patch<VoiceAgent>(`/voice/agents/${id}`, payload),
  publishAgent: (id: string) => api.post(`/voice/agents/${id}/publish`, {}),
  testAgent: (id: string, payload: Record<string, unknown>) => api.post(`/voice/agents/${id}/test`, payload),
  attachAgentKnowledge: (id: string, knowledge_base_ids: string[]) =>
    api.post(`/voice/agents/${id}/knowledge`, { knowledge_base_ids }),
  listCalls: (params?: { days?: number; direction?: string; status?: string; agent_id?: string; provider?: string }) => {
    const qs = new URLSearchParams()
    if (params?.days) qs.set('days', String(params.days))
    if (params?.direction) qs.set('direction', params.direction)
    if (params?.status) qs.set('status', params.status)
    if (params?.agent_id) qs.set('agent_id', params.agent_id)
    if (params?.provider) qs.set('provider', params.provider)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get<{ items: VoiceCallSession[]; outcome_summary?: any[]; duration_distribution?: any[] }>(`/voice/calls${suffix}`)
  },
  listConversations: (params?: string | { q?: string; sentiment?: string; intent?: string; days?: number }) => {
    if (typeof params === 'string') {
      return api.get<{ items: any[]; quality_summary?: any }>(params ? `/voice/conversations?q=${encodeURIComponent(params)}` : '/voice/conversations')
    }
    const qs = new URLSearchParams()
    if (params?.q) qs.set('q', params.q)
    if (params?.sentiment) qs.set('sentiment', params.sentiment)
    if (params?.intent) qs.set('intent', params.intent)
    if (params?.days) qs.set('days', String(params.days))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get<{ items: any[]; quality_summary?: any }>(`/voice/conversations${suffix}`)
  },
  placeOutboundCall: (payload: Record<string, unknown>) => api.post('/voice/calls/outbound', payload),
  getCallTranscripts: (callId: string) => api.get<{ items: any[]; transcripts?: any[] }>(`/voice/calls/${callId}/transcripts`),
  listPhoneNumbers: () => api.get<{ items: any[] }>('/voice/phone-numbers'),
  createPhoneNumber: (payload: Record<string, unknown>) => api.post('/voice/phone-numbers', payload),
  updatePhoneNumber: (id: string, payload: Record<string, unknown>) => api.patch(`/voice/phone-numbers/${id}`, payload),
  deletePhoneNumber: (id: string) => api.del(`/voice/phone-numbers/${id}`),
  listProviders: () => api.get<{ items: any[]; huggingface_registry?: Record<string, any> }>('/voice/providers'),
  createProvider: (payload: Record<string, unknown>) => api.post('/voice/providers', payload),
  testProvider: (id: string) => api.post<any>(`/voice/providers/${id}/test`, {}),
  deleteProvider: (id: string) => api.del(`/voice/providers/${id}`),
  benchmarkTts: (payload: {
    text: string
    language?: string
    targets?: string[]
    endpoint_overrides?: Record<string, string>
  }) =>
    api.post<{
      text: string
      language: string
      has_hf_credentials: boolean
      results: Array<{
        target: string
        model_id: string
        voice: string
        parameters?: string
        license: string
        commercial_approved: boolean
        governance_reason?: string | null
        notes?: string | null
        status: string
        ttfa_ms: number
        total_ms: number
        sample_rate_hz?: number | null
        characters: number
        audio_bytes_len: number
        content_type: string
        audio_base64?: string | null
        error?: string | null
      }>
    }>('/voice/tts/benchmark', payload),
  listCampaigns: () => api.get<{ items: any[] }>('/voice/campaigns'),
  createCampaign: (payload: Record<string, unknown>) => api.post('/voice/campaigns', payload),
  listContacts: () => api.get<{ items: any[] }>('/voice/contacts'),
  createContact: (payload: Record<string, unknown>) => api.post('/voice/contacts', payload),
  listKnowledgeBases: () => api.get<{ items: any[] }>('/voice/knowledge-bases'),
  createKnowledgeBase: (payload: Record<string, unknown>) => api.post('/voice/knowledge-bases', payload),
  listKbDocs: (kbId: string, q?: string) =>
    api.get<{ items: any[] }>(q ? `/voice/knowledge-bases/${kbId}/documents?q=${encodeURIComponent(q)}` : `/voice/knowledge-bases/${kbId}/documents`),
  addKbDoc: (kbId: string, payload: Record<string, unknown>) => api.post(`/voice/knowledge-bases/${kbId}/documents`, payload),
  uploadKbDoc: (kbId: string, formData: FormData) => api.upload(`/voice/knowledge-bases/${kbId}/upload`, formData),
  deleteKbDoc: (kbId: string, docId: string) => api.del(`/voice/knowledge-bases/${kbId}/documents/${docId}`),
  getBillingUsage: () => api.get<any>('/voice/billing/usage'),
  getLiveMonitor: () => api.get<any>('/voice/live'),
  updateCallState: (callId: string, payload: { status: string; note?: string; barge_in?: boolean }) =>
    api.post(`/voice/calls/${callId}/state`, payload),
  listTransfers: () => api.get<{ items: any[] }>('/voice/transfers'),
  transferCall: (callId: string, payload: { destination_number: string; fallback_number?: string; reason: string; context_summary?: string }) =>
    api.post(`/voice/calls/${callId}/transfer`, payload),
  updateTransferStatus: (transferId: string, status: string) =>
    api.patch(`/voice/transfers/${transferId}`, { status }),
  listCallLogs: (eventType?: string) =>
    api.get<{ items: any[] }>(eventType ? `/voice/logs?event_type=${encodeURIComponent(eventType)}` : '/voice/logs'),
  listSchedules: () => api.get<{ items: any[] }>('/voice/schedules'),
  createSchedule: (payload: Record<string, unknown>) => api.post('/voice/schedules', payload),
  deleteSchedule: (id: string) => api.del(`/voice/schedules/${id}`),
  listScheduledReports: () => api.get<{ items: any[] }>('/voice/reports/schedules'),
  createScheduledReport: (payload: Record<string, unknown>) => api.post('/voice/reports/schedules', payload),
  runScheduledReport: (id: string) => api.post(`/voice/reports/schedules/${id}/run`, {}),
  deleteScheduledReport: (id: string) => api.del(`/voice/reports/schedules/${id}`),
  getReportExportUrl: (params: { format: 'csv' | 'pdf'; report_type: string; days?: number; agent_id?: string; direction?: string; status?: string }) => {
    const qs = new URLSearchParams({ format: params.format, report_type: params.report_type })
    if (params.days) qs.set('days', String(params.days))
    if (params.agent_id) qs.set('agent_id', params.agent_id)
    if (params.direction) qs.set('direction', params.direction)
    if (params.status) qs.set('status', params.status)
    return `/api/v1/voice/reports/export?${qs.toString()}`
  },
  listTeam: () => api.get<{ items: any[]; roles: Record<string, string[]> }>('/voice/team'),
  inviteTeamMember: (payload: Record<string, unknown>) => api.post('/voice/team/invite', payload),
  updateTeamMember: (id: string, payload: Record<string, unknown>) => api.patch(`/voice/team/${id}`, payload),
  removeTeamMember: (id: string) => api.del(`/voice/team/${id}`),
  updateSubscription: (payload: Record<string, unknown>) => api.patch('/voice/billing/subscription', payload),
  generateInvoice: () => api.post('/voice/billing/invoices', {}),
  listAuditLogs: (params?: { action?: string; q?: string }) => {
    const qs = new URLSearchParams()
    if (params?.action) qs.set('action', params.action)
    if (params?.q) qs.set('q', params.q)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get<{ items: any[]; consent_summary?: any }>(`/voice/audit-logs${suffix}`)
  },
  getGovernance: () => api.get<any>('/voice/governance'),
  updateGovernance: (payload: Record<string, unknown>) => api.patch('/voice/governance', payload),
  createApiKey: (payload: { name: string; scopes: string[] }) => api.post<any>('/voice/api-keys', payload),
  rotateApiKey: (id: string) => api.post<any>(`/voice/api-keys/${id}/rotate`, {}),
  revokeApiKey: (id: string) => api.del(`/voice/api-keys/${id}`),
  createDataRequest: (payload: { request_type: 'EXPORT' | 'DELETE' | 'BACKUP'; subject_ref?: string; notes?: string }) =>
    api.post('/voice/governance/data-requests', payload),
  getPlatformCapabilities: () => api.get<any>('/voice/platform/capabilities'),
  getPlatformConfig: () => api.get<any>('/voice/platform/config'),
  updatePlatformConfig: (payload: Record<string, unknown>) => api.patch('/voice/platform/config', payload),
  listIvrRoutes: () => api.get<{ items: any[] }>('/voice/ivr'),
  createIvrRoute: (payload: Record<string, unknown>) => api.post('/voice/ivr', payload),
  deleteIvrRoute: (id: string) => api.del(`/voice/ivr/${id}`),
  listWebhookEndpoints: () => api.get<{ items: any[] }>('/voice/webhooks/endpoints'),
  createWebhookEndpoint: (payload: Record<string, unknown>) => api.post<any>('/voice/webhooks/endpoints', payload),
  deleteWebhookEndpoint: (id: string) => api.del(`/voice/webhooks/endpoints/${id}`),
  listQaEvaluations: () => api.get<{ items: any[] }>('/voice/qa/evaluations'),
  runQaEvaluation: (payload: { agent_id: string; test_utterance: string; expected_intent: string }) =>
    api.post<any>('/voice/qa/evaluate', payload),
  dispatchFollowup: (payload: { channel: string; recipient: string; payload?: Record<string, unknown> }) =>
    api.post('/voice/followups/send', payload),
}
