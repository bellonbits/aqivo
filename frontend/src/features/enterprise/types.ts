export type EnterpriseTab =
  | 'overview'
  | 'access'
  | 'access-users'
  | 'access-roles'
  | 'access-permissions'
  | 'access-groups'
  | 'access-sessions'
  | 'access-service-accounts'
  | 'data-governance'
  | 'dg-classification'
  | 'dg-catalog'
  | 'dg-ownership'
  | 'dg-stewardship'
  | 'dg-policies'
  | 'dg-lineage'
  | 'security'
  | 'sec-audit-logs'
  | 'sec-events'
  | 'sec-risks'
  | 'sec-alerts'
  | 'sec-investigations'
  | 'compliance'
  | 'comp-frameworks'
  | 'comp-controls'
  | 'comp-evidence'
  | 'comp-assessments'
  | 'privacy'
  | 'privacy-requests'
  | 'privacy-consent'
  | 'policies'
  | 'policy-detail'
  | 'retention'
  | 'retention-rules'
  | 'retention-records'
  | 'approvals'
  | 'approval-detail'
  | 'reports'
  | 'settings'
  | 'consolidation'

export interface IamUserItem {
  id: string
  email: string
  full_name?: string | null
  status?: string
  roles?: string[]
  last_login_at?: string | null
}

export interface IamRoleItem {
  id: string
  name: string
  description?: string | null
  permissions?: string[]
  is_system?: boolean
}

export interface IamSessionItem {
  id: string
  user_id?: string
  email?: string
  device_name?: string | null
  ip_address?: string | null
  created_at?: string | null
  expires_at?: string | null
  revoked?: boolean
}

export interface IamPolicyItem {
  id: string
  name: string
  effect?: string
  resource?: string
  action?: string
  created_at?: string | null
}

export interface ApiKeyItem {
  id: string
  name: string
  prefix: string
  scopes: string[]
  is_active: boolean
  created_at?: string | null
}
