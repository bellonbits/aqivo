const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8010/api/v1').replace(/\/+$/, '')

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('aqivo_iam_access_token')
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return
  if (token) localStorage.setItem('aqivo_iam_access_token', token)
  else localStorage.removeItem('aqivo_iam_access_token')
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const err = await res.json()
      msg = err.detail || msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const iamApi = {
  login: (payload: { email: string; password: string }) =>
    req<{ access_token: string; refresh_token: string; user: any; session_id: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: { email: string; password: string; full_name: string }) =>
    req<any>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => req<void>('/auth/logout', { method: 'POST' }),
  me: () => req<{ id: string; email: string; full_name: string; email_verified: boolean; session_id: string }>('/auth/me'),
  listSessions: () => req<{ items: any[] }>('/sessions'),
  listDevices: () => req<{ items: any[] }>('/sessions/devices'),
  listHistory: () => req<{ items: any[] }>('/sessions/history'),
  revokeSession: (id: string) => req<any>(`/sessions/${id}`, { method: 'DELETE' }),
  revokeOthers: () => req<{ revoked_count: number }>('/sessions/others', { method: 'DELETE' }),
  listOrganizations: () => req<{ items: any[] }>('/organizations'),
  createOrganization: (payload: { name: string }) => req<any>('/organizations', { method: 'POST', body: JSON.stringify(payload) }),
  listWorkspaces: (orgId: string) => req<{ items: any[] }>(`/organizations/${orgId}/workspaces`),
  createWorkspace: (orgId: string, payload: { name: string }) =>
    req<any>(`/organizations/${orgId}/workspaces`, { method: 'POST', body: JSON.stringify(payload) }),
  listMembers: (orgId: string) => req<{ items: any[] }>(`/organizations/${orgId}/members`),
  inviteMember: (orgId: string, payload: { email: string; workspace_id?: string }) =>
    req<any>(`/organizations/${orgId}/invitations`, { method: 'POST', body: JSON.stringify(payload) }),
  listProducts: () => req<{ items: any[] }>('/products'),
  listPermissions: () => req<{ items: any[] }>('/permissions'),
  listRoles: (orgId?: string) => req<{ items: any[] }>(orgId ? `/roles?organization_id=${orgId}` : '/roles'),
  createRole: (payload: Record<string, unknown>) => req<any>('/roles', { method: 'POST', body: JSON.stringify(payload) }),
  listPolicies: (orgId: string) => req<{ items: any[] }>(`/authorization/policies?organization_id=${orgId}`),
  createPolicy: (payload: Record<string, unknown>) =>
    req<any>('/authorization/policies', { method: 'POST', body: JSON.stringify(payload) }),
  deletePolicy: (id: string) => req<void>(`/authorization/policies/${id}`, { method: 'DELETE' }),
  listMfa: () => req<{ items: any[] }>('/mfa'),
  enrollMfa: (payload: { method_type: string; label: string }) =>
    req<any>('/mfa/enroll', { method: 'POST', body: JSON.stringify(payload) }),
  listOAuthClients: (orgId: string) => req<{ items: any[] }>(`/oauth/clients?organization_id=${orgId}`),
  createOAuthClient: (payload: Record<string, unknown>) =>
    req<any>('/oauth/clients', { method: 'POST', body: JSON.stringify(payload) }),
  listApiKeys: (orgId: string) => req<{ items: any[] }>(`/api-keys?organization_id=${orgId}`),
  createApiKey: (payload: { organization_id: string; name: string; scopes: string[] }) =>
    req<any>('/api-keys', { method: 'POST', body: JSON.stringify(payload) }),
  rotateApiKey: (id: string) => req<any>(`/api-keys/${id}/rotate`, { method: 'POST' }),
  listAuditLogs: (orgId: string) => req<{ items: any[] }>(`/audit-logs?organization_id=${orgId}`),
}
