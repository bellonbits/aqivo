import { api } from '@/lib/api'

export const iamApi = {
  listSessions: (allOrg = false) => api.get<{ items: any[] }>(`/iam/sessions?all_org=${allOrg}`),
  revokeSession: (id: string) => api.post(`/iam/sessions/${id}/revoke`, {}),
  revokeAllSessions: () => api.post<{ revoked_count: number }>('/iam/sessions/revoke-all', {}),
  listDevices: () => api.get<{ items: any[] }>('/iam/devices'),
  listAuthEvents: () => api.get<{ items: any[] }>('/iam/auth-events'),
  listPermissions: () => api.get<{ items: any[] }>('/iam/permissions'),
  listRoles: () => api.get<{ items: any[] }>('/iam/roles'),
  createRole: (payload: Record<string, unknown>) => api.post('/iam/roles', payload),
  deleteRole: (id: string) => api.del(`/iam/roles/${id}`),
  assignUserRole: (userId: string, payload: { role_id: string; reason?: string }) =>
    api.post(`/iam/users/${userId}/roles`, payload),
  removeUserRole: (userId: string, roleId: string) => api.del(`/iam/users/${userId}/roles/${roleId}`),
  listRoleHistory: () => api.get<{ items: any[] }>('/iam/role-history'),
  listUsers: () => api.get<{ users: any[]; invitations: any[] }>('/iam/users'),
  createInvitation: (payload: { email: string; role_name: string }) => api.post('/iam/invitations', payload),
  revokeInvitation: (id: string) => api.post(`/iam/invitations/${id}/revoke`, {}),
  listPolicies: () => api.get<{ items: any[] }>('/iam/policies'),
  createPolicy: (payload: Record<string, unknown>) => api.post('/iam/policies', payload),
  deletePolicy: (id: string) => api.del(`/iam/policies/${id}`),
  getSecurityPolicy: () => api.get<any>('/iam/security-policy'),
  updateSecurityPolicy: (payload: Record<string, unknown>) => api.patch('/iam/security-policy', payload),
  listMfa: () => api.get<{ items: any[] }>('/iam/mfa'),
  enrollMfa: (payload: { method_type: string; label: string }) => api.post<any>('/iam/mfa/enroll', payload),
  verifyMfa: (payload: { method_id: string; code: string }) => api.post('/iam/mfa/verify', payload),
  listAuditLogs: () => api.get<{ items: any[] }>('/iam/audit-logs'),
}
