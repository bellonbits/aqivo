import { api } from '@/lib/api'
import type { ApiKeyItem, IamPolicyItem, IamRoleItem, IamSessionItem, IamUserItem } from '../types'

export const enterpriseApi = {
  // Enterprise Intel
  getConsolidation: (targetCurrency: string) =>
    api.get<any>('/enterprise/consolidation', { target_currency: targetCurrency }),
  addElimination: (payload: Record<string, unknown>) => api.post('/enterprise/eliminations', payload),
  listAlertRules: () => api.get<{ items: any[] }>('/enterprise/alerts/rules'),
  createAlertRule: (payload: Record<string, unknown>) => api.post('/enterprise/alerts/rules', payload),
  evaluateAlerts: () => api.post<{ triggered_count: number }>('/enterprise/alerts/evaluate', {}),
  listIncidents: () => api.get<{ items: any[] }>('/enterprise/alerts/incidents'),
  acknowledgeIncident: (id: string) => api.post(`/enterprise/alerts/incidents/${id}/acknowledge`, {}),
  listWebhooks: () => api.get<{ items: any[] }>('/enterprise/webhooks'),
  createWebhook: (payload: Record<string, unknown>) => api.post('/enterprise/webhooks', payload),
  listWidgets: () => api.get<{ items: any[] }>('/enterprise/widgets'),
  createWidget: (payload: Record<string, unknown>) => api.post('/enterprise/widgets', payload),
  listApiKeys: () => api.get<{ items: ApiKeyItem[] }>('/enterprise/api-keys'),
  createApiKey: (payload: { name: string; scopes: string[] }) =>
    api.post<{ id: string; name: string; prefix: string; raw_key: string }>('/enterprise/api-keys', payload),
  revokeApiKey: (id: string) => api.del(`/enterprise/api-keys/${id}`),
  getComplianceSummary: () => api.get<any>('/enterprise/compliance/summary'),
  getHealth: () => api.get<any>('/enterprise/health'),
  getReadiness: () => api.get<any>('/enterprise/readiness'),

  // IAM & RBAC
  listIamUsers: () => api.get<{ items: IamUserItem[] }>('/iam/users'),
  listIamRoles: () => api.get<{ items: IamRoleItem[] }>('/iam/roles'),
  listIamPermissions: () => api.get<{ items: any[] }>('/iam/permissions'),
  listIamSessions: () => api.get<{ items: IamSessionItem[] }>('/iam/sessions'),
  revokeIamSession: (id: string) => api.post(`/iam/sessions/${id}/revoke`, {}),
  revokeAllSessions: () => api.post('/iam/sessions/revoke-all', {}),
  listAuthEvents: () => api.get<{ items: any[] }>('/iam/auth-events'),
  listIamPolicies: () => api.get<{ items: IamPolicyItem[] }>('/iam/policies'),
  createIamPolicy: (payload: { name: string; effect: string; resource: string; action: string }) =>
    api.post('/iam/policies', payload),
  deleteIamPolicy: (id: string) => api.del(`/iam/policies/${id}`),
  getSecurityPolicy: () => api.get<any>('/iam/security-policy'),

  // Org & BI Assets
  listDepartments: () => api.get<{ items: any[] }>('/org/departments'),
  listAuditLogs: (limit = 50) => api.get<{ items: any[] }>('/org/audit-logs', { limit }),
  listDatasets: () => api.get<{ items: any[] }>('/analytics-bi/datasets'),
  listMetrics: () => api.get<{ items: any[] }>('/analytics-bi/metrics'),
  listDashboards: () => api.get<{ items: any[] }>('/analytics-bi/dashboards'),
  getLineageAndDr: () => api.get<any>('/analytics-bi/enterprise/lineage-and-dr'),
  embedDashboardToken: (dashboardId: string) =>
    api.post<{ embed_token: string; iframe_snippet: string; expires_at: string }>(
      '/analytics-bi/enterprise/embed-token',
      { dashboard_id: dashboardId }
    ),
  listFailedJobs: () => api.get<{ items: any[] }>('/ingestion/jobs', { status: 'FAILED', limit: 15 }),
}
