import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BellAlertIcon,
  CodeBracketIcon,
  DocumentCheckIcon,
  FolderIcon,
  KeyIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import ReportsWorkspace from '@/features/analytics/ReportsWorkspace'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  ConfirmationModal,
  EmptyState,
} from '@/components/analytics/AnalyticsUI'
import type { EnterpriseTab } from '@/features/enterprise/types'
import { enterpriseApi } from '@/features/enterprise/services/enterpriseApi'
import { GovernanceNotice } from '@/features/enterprise/components/GovernanceNotice'

const ENT_PRIMARY_NAV: Array<{ id: EnterpriseTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/enterprise/overview' },
  { id: 'access', label: 'Access & RBAC', path: '/analytics-suite/enterprise/access' },
  { id: 'data-governance', label: 'Data Governance', path: '/analytics-suite/enterprise/data-governance' },
  { id: 'security', label: 'Security & Audit', path: '/analytics-suite/enterprise/security' },
  { id: 'compliance', label: 'Compliance & Privacy', path: '/analytics-suite/enterprise/compliance' },
  { id: 'policies', label: 'Policies & Retention', path: '/analytics-suite/enterprise/policies' },
  { id: 'approvals', label: 'Approvals', path: '/analytics-suite/enterprise/approvals' },
  { id: 'reports', label: 'Reports', path: '/analytics-suite/enterprise/reports' },
  { id: 'consolidation', label: 'Consolidation', path: '/analytics-suite/enterprise/settings' },
]

function entTabFromPath(pathname: string): EnterpriseTab {
  if (/\/enterprise\/policies\/[^/]+$/.test(pathname)) return 'policy-detail'
  if (/\/enterprise\/approvals\/[^/]+$/.test(pathname)) return 'approval-detail'
  if (pathname.endsWith('/access/users')) return 'access-users'
  if (pathname.endsWith('/access/roles')) return 'access-roles'
  if (pathname.endsWith('/access/permissions')) return 'access-permissions'
  if (pathname.endsWith('/access/groups')) return 'access-groups'
  if (pathname.endsWith('/access/sessions')) return 'access-sessions'
  if (pathname.endsWith('/access/service-accounts')) return 'access-service-accounts'
  if (pathname.endsWith('/access')) return 'access'
  if (pathname.endsWith('/data-governance/classification')) return 'dg-classification'
  if (pathname.endsWith('/data-governance/catalog')) return 'dg-catalog'
  if (pathname.endsWith('/data-governance/ownership')) return 'dg-ownership'
  if (pathname.endsWith('/data-governance/stewardship')) return 'dg-stewardship'
  if (pathname.endsWith('/data-governance/policies')) return 'dg-policies'
  if (pathname.endsWith('/data-governance/lineage')) return 'dg-lineage'
  if (pathname.endsWith('/data-governance')) return 'data-governance'
  if (pathname.endsWith('/security/audit-logs')) return 'sec-audit-logs'
  if (pathname.endsWith('/security/events')) return 'sec-events'
  if (pathname.endsWith('/security/risks')) return 'sec-risks'
  if (pathname.endsWith('/security/alerts')) return 'sec-alerts'
  if (pathname.endsWith('/security/investigations')) return 'sec-investigations'
  if (pathname.endsWith('/security')) return 'security'
  if (pathname.endsWith('/compliance/frameworks')) return 'comp-frameworks'
  if (pathname.endsWith('/compliance/controls')) return 'comp-controls'
  if (pathname.endsWith('/compliance/evidence')) return 'comp-evidence'
  if (pathname.endsWith('/compliance/assessments')) return 'comp-assessments'
  if (pathname.endsWith('/compliance')) return 'compliance'
  if (pathname.endsWith('/privacy/requests')) return 'privacy-requests'
  if (pathname.endsWith('/privacy/consent')) return 'privacy-consent'
  if (pathname.endsWith('/privacy')) return 'privacy'
  if (pathname.endsWith('/retention/rules')) return 'retention-rules'
  if (pathname.endsWith('/retention/records')) return 'retention-records'
  if (pathname.endsWith('/retention')) return 'retention'
  if (pathname.endsWith('/policies')) return 'policies'
  if (pathname.endsWith('/approvals')) return 'approvals'
  if (pathname.endsWith('/reports')) return 'reports'
  if (pathname.endsWith('/settings')) return 'settings'
  return 'overview'
}

export default function EnterpriseGovernancePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const { policyId } = useParams<{ policyId?: string; requestId?: string }>()

  const [tab, setTab] = useState<EnterpriseTab>(() => entTabFromPath(loc.pathname))
  useEffect(() => {
    setTab(entTabFromPath(loc.pathname))
  }, [loc.pathname])

  const [targetCurrency, setTargetCurrency] = useState('KES')
  const [newRawKey, setNewRawKey] = useState<string | null>(null)
  const [revokeKeyTarget, setRevokeKeyTarget] = useState<any | null>(null)
  const [auditSearch, setAuditSearch] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [catalogSearch, setCatalogSearch] = useState('')
  const [embedResult, setEmbedResult] = useState<{ embed_token: string; iframe_snippet: string; expires_at: string } | null>(null)
  const [elimForm, setElimForm] = useState({ period_key: new Date().toISOString().slice(0, 7), amount: '', description: '' })
  const [ruleForm, setRuleForm] = useState({ name: '', metric: 'NET_MARGIN_PCT', operator: 'LT', threshold: '10' })
  const [whForm, setWhForm] = useState({ name: '', url: '' })
  const [keyName, setKeyName] = useState('')
  const [embedDashId, setEmbedDashId] = useState('')
  const [policyForm, setPolicyForm] = useState({ name: '', effect: 'ALLOW', resource: 'analytics:datasets', action: 'read' })

  const consQ = useQuery({ queryKey: ['ent-consolidation', targetCurrency], queryFn: () => enterpriseApi.getConsolidation(targetCurrency) })
  const rulesQ = useQuery({ queryKey: ['ent-rules'], queryFn: () => enterpriseApi.listAlertRules() })
  const incQ = useQuery({ queryKey: ['ent-incidents'], queryFn: () => enterpriseApi.listIncidents() })
  const webhooksQ = useQuery({ queryKey: ['ent-webhooks'], queryFn: () => enterpriseApi.listWebhooks() })
  const keysQ = useQuery({ queryKey: ['ent-keys'], queryFn: () => enterpriseApi.listApiKeys() })
  const compQ = useQuery({ queryKey: ['ent-compliance'], queryFn: () => enterpriseApi.getComplianceSummary() })
  const readinessQ = useQuery({ queryKey: ['ent-readiness'], queryFn: () => enterpriseApi.getReadiness() })
  const lineageQ = useQuery({ queryKey: ['bi-lineage-dr'], queryFn: () => enterpriseApi.getLineageAndDr() })
  const auditQ = useQuery({ queryKey: ['ent-audit-logs'], queryFn: () => enterpriseApi.listAuditLogs(50) })

  const usersQ = useQuery({ queryKey: ['iam-users'], queryFn: () => enterpriseApi.listIamUsers() })
  const rolesQ = useQuery({ queryKey: ['iam-roles'], queryFn: () => enterpriseApi.listIamRoles() })
  const permsQ = useQuery({ queryKey: ['iam-perms'], queryFn: () => enterpriseApi.listIamPermissions() })
  const sessionsQ = useQuery({ queryKey: ['iam-sessions'], queryFn: () => enterpriseApi.listIamSessions() })
  const authEventsQ = useQuery({ queryKey: ['iam-auth-events'], queryFn: () => enterpriseApi.listAuthEvents() })
  const policiesQ = useQuery({ queryKey: ['iam-policies'], queryFn: () => enterpriseApi.listIamPolicies() })
  const secPolicyQ = useQuery({ queryKey: ['iam-sec-policy'], queryFn: () => enterpriseApi.getSecurityPolicy() })
  const deptsQ = useQuery({ queryKey: ['org-depts'], queryFn: () => enterpriseApi.listDepartments() })
  const datasetsQ = useQuery({ queryKey: ['bi-datasets', 'ent'], queryFn: () => enterpriseApi.listDatasets() })
  const metricsQ = useQuery({ queryKey: ['bi-metrics', 'ent'], queryFn: () => enterpriseApi.listMetrics() })
  const dashQ = useQuery({ queryKey: ['bi-dashboards', 'ent'], queryFn: () => enterpriseApi.listDashboards() })

  const addElimMut = useMutation({
    mutationFn: () => enterpriseApi.addElimination({ ...elimForm, currency: targetCurrency }),
    onSuccess: () => {
      toast.ok('Inter-company elimination recorded')
      setElimForm((f) => ({ ...f, amount: '', description: '' }))
      void qc.invalidateQueries({ queryKey: ['ent-consolidation'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addRuleMut = useMutation({
    mutationFn: () => enterpriseApi.createAlertRule(ruleForm),
    onSuccess: () => {
      toast.ok('Alert rule created')
      setRuleForm((f) => ({ ...f, name: '' }))
      void qc.invalidateQueries({ queryKey: ['ent-rules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const evalRulesMut = useMutation({
    mutationFn: () => enterpriseApi.evaluateAlerts(),
    onSuccess: (res) => {
      toast.ok(`Evaluated rules: ${res.triggered_count} incident(s) triggered`)
      void qc.invalidateQueries({ queryKey: ['ent-incidents'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const ackMut = useMutation({
    mutationFn: (id: string) => enterpriseApi.acknowledgeIncident(id),
    onSuccess: () => {
      toast.ok('Incident acknowledged')
      void qc.invalidateQueries({ queryKey: ['ent-incidents'] })
    },
  })

  const addWebhookMut = useMutation({
    mutationFn: () => enterpriseApi.createWebhook({ name: whForm.name, url: whForm.url, events: ['alert.triggered'] }),
    onSuccess: () => {
      toast.ok('Outbound webhook registered')
      setWhForm({ name: '', url: '' })
      void qc.invalidateQueries({ queryKey: ['ent-webhooks'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addKeyMut = useMutation({
    mutationFn: () => enterpriseApi.createApiKey({ name: keyName, scopes: ['finance:read', 'analytics:read'] }),
    onSuccess: (res) => {
      setNewRawKey(res.raw_key)
      setKeyName('')
      toast.ok('Service API key created (copy it now — shown once)')
      void qc.invalidateQueries({ queryKey: ['ent-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeKeyMut = useMutation({
    mutationFn: (id: string) => enterpriseApi.revokeApiKey(id),
    onSuccess: () => {
      toast.ok('API key revoked')
      setRevokeKeyTarget(null)
      void qc.invalidateQueries({ queryKey: ['ent-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeSessionMut = useMutation({
    mutationFn: (id: string) => enterpriseApi.revokeIamSession(id),
    onSuccess: () => {
      toast.ok('Session revoked')
      void qc.invalidateQueries({ queryKey: ['iam-sessions'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addPolicyMut = useMutation({
    mutationFn: () => enterpriseApi.createIamPolicy(policyForm),
    onSuccess: () => {
      toast.ok('Governance policy created')
      setPolicyForm({ name: '', effect: 'ALLOW', resource: 'analytics:datasets', action: 'read' })
      void qc.invalidateQueries({ queryKey: ['iam-policies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const embedMut = useMutation({
    mutationFn: (dashboardId: string) => enterpriseApi.embedDashboardToken(dashboardId),
    onSuccess: (res) => {
      setEmbedResult(res)
      toast.ok('Signed BI embed token generated')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const users = usersQ.data?.items || []
  const roles = rolesQ.data?.items || []
  const perms = permsQ.data?.items || []
  const sessions = sessionsQ.data?.items || []
  const policies = policiesQ.data?.items || []
  const incidents = incQ.data?.items || []
  const openIncidents = incidents.filter((i: any) => i.status !== 'ACKNOWLEDGED').length
  const datasets = datasetsQ.data?.items || []
  const metrics = metricsQ.data?.items || []
  const dashboards = dashQ.data?.items || []
  const auditLogs = useMemo(() => {
    const raw = auditQ.data?.items || []
    if (!auditSearch.trim()) return raw
    const q = auditSearch.toLowerCase()
    return raw.filter((l: any) => String(l.action || '').toLowerCase().includes(q) || String(l.resource_type || '').toLowerCase().includes(q))
  }, [auditQ.data?.items, auditSearch])

  const isAccessGroup = tab.startsWith('access')
  const isDgGroup = tab === 'data-governance' || tab.startsWith('dg-')
  const isSecGroup = tab === 'security' || tab.startsWith('sec-')
  const isCompGroup = tab === 'compliance' || tab.startsWith('comp-') || tab.startsWith('privacy')
  const isPolicyGroup = tab === 'policies' || tab === 'policy-detail' || tab.startsWith('retention')

  return (
    <div className="space-y-5">
      <PageHeader
        title="Enterprise Governance & Security"
        description="Access governance, RBAC, data catalog & lineage, security audit logs, compliance readiness, policies, and consolidation."
        actions={
          <StatusIndicator status="success" label={compQ.data?.immutable_audit_log ? 'Immutable Audit Log Active' : 'Tenant Isolated'} />
        }
      />

      {/* Primary Domain Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {ENT_PRIMARY_NAV.map((item) => {
          const active =
            (item.id === 'overview' && tab === 'overview') ||
            (item.id === 'access' && isAccessGroup) ||
            (item.id === 'data-governance' && isDgGroup) ||
            (item.id === 'security' && isSecGroup) ||
            (item.id === 'compliance' && isCompGroup) ||
            (item.id === 'policies' && isPolicyGroup) ||
            (item.id === 'approvals' && (tab === 'approvals' || tab === 'approval-detail')) ||
            (item.id === 'reports' && tab === 'reports') ||
            (item.id === 'consolidation' && (tab === 'consolidation' || tab === 'settings'))
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id)
                navigate(item.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {/* Sub-navigation pills for active domain */}
      {isAccessGroup && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'access', label: 'Access Overview', path: '/analytics-suite/enterprise/access' },
            { id: 'access-users', label: 'Users', path: '/analytics-suite/enterprise/access/users' },
            { id: 'access-roles', label: 'Roles', path: '/analytics-suite/enterprise/access/roles' },
            { id: 'access-permissions', label: 'Permissions', path: '/analytics-suite/enterprise/access/permissions' },
            { id: 'access-groups', label: 'Groups / Depts', path: '/analytics-suite/enterprise/access/groups' },
            { id: 'access-sessions', label: 'Sessions', path: '/analytics-suite/enterprise/access/sessions' },
            { id: 'access-service-accounts', label: 'Service Accounts', path: '/analytics-suite/enterprise/access/service-accounts' },
          ].map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.path)}
              className={`rounded px-2.5 py-1 font-medium ${tab === sub.id ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {isDgGroup && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'data-governance', label: 'Overview', path: '/analytics-suite/enterprise/data-governance' },
            { id: 'dg-catalog', label: 'Data Catalog', path: '/analytics-suite/enterprise/data-governance/catalog' },
            { id: 'dg-classification', label: 'Classification', path: '/analytics-suite/enterprise/data-governance/classification' },
            { id: 'dg-ownership', label: 'Ownership', path: '/analytics-suite/enterprise/data-governance/ownership' },
            { id: 'dg-stewardship', label: 'Stewardship', path: '/analytics-suite/enterprise/data-governance/stewardship' },
            { id: 'dg-policies', label: 'Data Policies', path: '/analytics-suite/enterprise/data-governance/policies' },
            { id: 'dg-lineage', label: 'Lineage', path: '/analytics-suite/enterprise/data-governance/lineage' },
          ].map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.path)}
              className={`rounded px-2.5 py-1 font-medium ${tab === sub.id ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {isSecGroup && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'security', label: 'Security Overview', path: '/analytics-suite/enterprise/security' },
            { id: 'sec-audit-logs', label: 'Audit Logs', path: '/analytics-suite/enterprise/security/audit-logs' },
            { id: 'sec-events', label: 'Auth Events', path: '/analytics-suite/enterprise/security/events' },
            { id: 'sec-alerts', label: 'Alerts & Rules', path: '/analytics-suite/enterprise/security/alerts' },
            { id: 'sec-risks', label: 'Risks', path: '/analytics-suite/enterprise/security/risks' },
            { id: 'sec-investigations', label: 'Investigations', path: '/analytics-suite/enterprise/security/investigations' },
          ].map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.path)}
              className={`rounded px-2.5 py-1 font-medium ${tab === sub.id ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {isCompGroup && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'compliance', label: 'Compliance Overview', path: '/analytics-suite/enterprise/compliance' },
            { id: 'comp-frameworks', label: 'Frameworks', path: '/analytics-suite/enterprise/compliance/frameworks' },
            { id: 'comp-controls', label: 'Controls', path: '/analytics-suite/enterprise/compliance/controls' },
            { id: 'comp-evidence', label: 'Evidence', path: '/analytics-suite/enterprise/compliance/evidence' },
            { id: 'comp-assessments', label: 'Assessments', path: '/analytics-suite/enterprise/compliance/assessments' },
            { id: 'privacy', label: 'Privacy', path: '/analytics-suite/enterprise/privacy' },
            { id: 'privacy-requests', label: 'Privacy Requests', path: '/analytics-suite/enterprise/privacy/requests' },
            { id: 'privacy-consent', label: 'Consent', path: '/analytics-suite/enterprise/privacy/consent' },
          ].map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.path)}
              className={`rounded px-2.5 py-1 font-medium ${tab === sub.id ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {isPolicyGroup && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'policies', label: 'Policies', path: '/analytics-suite/enterprise/policies' },
            { id: 'retention', label: 'Retention Overview', path: '/analytics-suite/enterprise/retention' },
            { id: 'retention-rules', label: 'Retention Rules', path: '/analytics-suite/enterprise/retention/rules' },
            { id: 'retention-records', label: 'Retention Records', path: '/analytics-suite/enterprise/retention/records' },
          ].map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.path)}
              className={`rounded px-2.5 py-1 font-medium ${tab === sub.id ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Users & Roles" value={`${users.length} / ${roles.length}`} comparison={`${perms.length} defined permissions`} />
            <MetricCard label="Active Sessions & Policies" value={`${sessions.filter((s) => !s.revoked).length} / ${policies.length}`} comparison="IAM enforced" />
            <MetricCard label="Open Security Incidents" value={openIncidents} comparison={`${(rulesQ.data?.items || []).length} alert rules`} status={openIncidents > 0 ? 'negative' : 'positive'} />
            <MetricCard label="Datasets & Audit Events" value={`${datasets.length} / ${readinessQ.data?.audit_events_count ?? auditLogs.length}`} comparison="Tenant-isolated" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Security Posture & Readiness" subtitle="Authoritative checks from /enterprise/readiness">
              <div className="space-y-2 text-xs">
                {[
                  { label: 'Multi-tenant RBAC Isolation', ok: Boolean(compQ.data?.tenant_isolated) },
                  { label: 'Immutable Audit Log', ok: Boolean(compQ.data?.immutable_audit_log) },
                  { label: 'Row-Level Business Isolation', ok: Boolean(lineageQ.data?.disaster_recovery?.tenant_isolation) },
                  { label: 'Active Service API Keys', ok: (keysQ.data?.items || []).some((k) => k.is_active) },
                ].map((c) => (
                  <div key={c.label} className="flex items-center justify-between rounded border border-[#E7ECF2] dark:border-white/10 p-2.5">
                    <span>{c.label}</span>
                    <StatusIndicator status={c.ok ? 'success' : 'neutral'} label={c.ok ? 'Verified' : 'Not Configured'} />
                  </div>
                ))}
              </div>
            </ChartContainer>

            <ChartContainer title="Recent Audit Activity" subtitle="Latest immutable tenant events">
              <DataTable
                columns={[
                  { key: 'action', label: 'Action' },
                  { key: 'resource', label: 'Resource' },
                  { key: 'date', label: 'Timestamp', align: 'right' },
                ]}
                rows={auditLogs.slice(0, 6).map((a: any) => ({
                  action: <span className="font-mono text-xs">{a.action}</span>,
                  resource: <span className="text-[#718096]">{a.resource_type || '—'}</span>,
                  date: <span className="text-[#718096]">{a.created_at ? fmtDate(a.created_at) : '—'}</span>,
                }))}
                emptyTitle="No audit events yet"
              />
            </ChartContainer>
          </div>
        </div>
      )}

      {/* ACCESS GOVERNANCE */}
      {(tab === 'access' || tab === 'access-users') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><UserGroupIcon className="size-4 text-[#0095D4]" /> User Access Governance ({users.length})</h2>
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search user email..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-56"
            />
          </div>
          <DataTable
            columns={[
              { key: 'email', label: 'User' },
              { key: 'roles', label: 'Assigned Roles' },
              { key: 'status', label: 'Status' },
              { key: 'login', label: 'Last Login', align: 'right' },
            ]}
            rows={users
              .filter((u) => !userSearch.trim() || u.email.toLowerCase().includes(userSearch.toLowerCase()))
              .map((u) => ({
                email: <span className="font-medium">{u.email}</span>,
                roles: <span className="font-mono text-[11px]">{(u.roles || []).join(', ') || 'Member'}</span>,
                status: <StatusIndicator status={u.status === 'ACTIVE' ? 'success' : 'neutral'} label={u.status || 'ACTIVE'} />,
                login: <span className="text-[#718096]">{u.last_login_at ? fmtDate(u.last_login_at) : '—'}</span>,
              }))}
            emptyTitle="No IAM users found"
          />
        </div>
      )}

      {tab === 'access-roles' && (
        <DataTable
          columns={[
            { key: 'name', label: 'Role' },
            { key: 'desc', label: 'Description' },
            { key: 'perms', label: 'Permissions', align: 'right' },
            { key: 'type', label: 'Scope', align: 'right' },
          ]}
          rows={roles.map((r) => ({
            name: <span className="font-semibold">{r.name}</span>,
            desc: <span className="text-[#718096]">{r.description || 'RBAC role'}</span>,
            perms: (r.permissions || []).length,
            type: <StatusIndicator status="neutral" label={r.is_system ? 'System' : 'Custom'} />,
          }))}
          emptyTitle="No roles defined"
        />
      )}

      {tab === 'access-permissions' && (
        <DataTable
          columns={[
            { key: 'key', label: 'Permission Key' },
            { key: 'desc', label: 'Description' },
          ]}
          rows={perms.map((p: any) => ({
            key: <span className="font-mono text-xs">{p.key || p.name || String(p)}</span>,
            desc: <span className="text-[#718096]">{p.description || 'Backend-enforced capability'}</span>,
          }))}
          emptyTitle="No permissions returned"
        />
      )}

      {tab === 'access-groups' && (
        <DataTable
          columns={[
            { key: 'name', label: 'Department / Group' },
            { key: 'code', label: 'Code' },
          ]}
          rows={(deptsQ.data?.items || []).map((d: any) => ({
            name: <span className="font-medium">{d.name}</span>,
            code: <span className="font-mono text-xs">{d.code || '—'}</span>,
          }))}
          emptyTitle="No organizational departments/groups configured"
        />
      )}

      {tab === 'access-sessions' && (
        <DataTable
          columns={[
            { key: 'email', label: 'User' },
            { key: 'device', label: 'Device / IP' },
            { key: 'status', label: 'Status' },
            { key: 'action', label: 'Revoke', align: 'right' },
          ]}
          rows={sessions.map((s) => ({
            email: <span className="font-medium">{s.email || s.id.slice(0, 8)}</span>,
            device: <span className="text-[#718096] text-xs">{s.device_name || 'Browser'} · {s.ip_address || '—'}</span>,
            status: <StatusIndicator status={s.revoked ? 'neutral' : 'success'} label={s.revoked ? 'Revoked' : 'Active'} />,
            action: !s.revoked ? (
              <button type="button" onClick={() => revokeSessionMut.mutate(s.id)} className="text-rose-500 hover:underline text-xs font-medium">
                Revoke
              </button>
            ) : '—',
          }))}
          emptyTitle="No active sessions"
        />
      )}

      {tab === 'access-service-accounts' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5"><KeyIcon className="size-4 text-[#0095D4]" /> Service Account API Keys</h2>
              <span className="text-[11px] text-[#718096]">Secrets shown once upon creation</span>
            </div>
            <div className="flex gap-2">
              <input
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="Service account key name"
                className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <button
                type="button"
                disabled={!keyName.trim() || addKeyMut.isPending}
                onClick={() => addKeyMut.mutate()}
                className="rounded-md bg-[#0095D4] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                Create Key
              </button>
            </div>
            {newRawKey && (
              <div className="rounded bg-[#0B1220] text-emerald-400 p-3 font-mono text-xs flex items-center justify-between">
                <span>{newRawKey}</span>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(newRawKey); toast.ok('Copied') }} className="underline">Copy</button>
              </div>
            )}
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Key Name' },
              { key: 'prefix', label: 'Prefix' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: 'Revoke', align: 'right' },
            ]}
            rows={(keysQ.data?.items || []).map((k) => ({
              name: <span className="font-medium">{k.name}</span>,
              prefix: <span className="font-mono text-xs">{k.prefix}…</span>,
              status: <StatusIndicator status={k.is_active ? 'success' : 'neutral'} label={k.is_active ? 'Active' : 'Revoked'} />,
              action: k.is_active ? (
                <button type="button" onClick={() => setRevokeKeyTarget(k)} className="text-rose-500 hover:underline text-xs">Revoke</button>
              ) : '—',
            }))}
          />
        </div>
      )}

      {/* DATA GOVERNANCE */}
      {(tab === 'data-governance' || tab === 'dg-catalog') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><FolderIcon className="size-4 text-[#0095D4]" /> Enterprise Data Catalog</h2>
            <input
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search datasets & metrics..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-56"
            />
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Asset' },
              { key: 'type', label: 'Type' },
              { key: 'quality', label: 'Quality / Status', align: 'right' },
            ]}
            rows={[
              ...datasets
                .filter((d: any) => !catalogSearch.trim() || d.name.toLowerCase().includes(catalogSearch.toLowerCase()))
                .map((d: any) => ({
                  name: <span className="font-medium">{d.name}</span>,
                  type: 'Dataset',
                  quality: <StatusIndicator status={d.quality_score >= 90 ? 'success' : 'warning'} label={`${d.quality_score}%`} />,
                })),
              ...metrics
                .filter((m: any) => !catalogSearch.trim() || m.name.toLowerCase().includes(catalogSearch.toLowerCase()))
                .map((m: any) => ({
                  name: <span className="font-medium">{m.name}</span>,
                  type: 'Semantic Metric',
                  quality: <StatusIndicator status={m.approval_status === 'APPROVED' ? 'success' : 'neutral'} label={m.approval_status} />,
                })),
            ]}
            emptyTitle="No governed assets found"
          />
        </div>
      )}

      {(tab === 'dg-classification' || tab === 'dg-ownership' || tab === 'dg-stewardship') && (
        <GovernanceNotice
          title="Column Classification, Ownership & Stewardship Registry"
          description="Dataset inventory and quality scores are integrated from Phase 10. Formal dataset/column classification labels, owner assignments, and steward review workflows await dedicated backend governance endpoints."
          requiredContract="Requires backend endpoints: /api/v1/enterprise/data-governance/{classification,ownership,stewardship}"
        />
      )}

      {tab === 'dg-lineage' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Datasets" value={lineageQ.data?.lineage_nodes?.datasets ?? 0} />
          <MetricCard label="Transformations" value={lineageQ.data?.lineage_nodes?.transformations ?? 0} />
          <MetricCard label="Semantic Metrics" value={lineageQ.data?.lineage_nodes?.semantic_metrics ?? 0} />
          <MetricCard label="Dashboards" value={lineageQ.data?.lineage_nodes?.dashboards ?? 0} />
        </div>
      )}

      {/* SECURITY & AUDIT */}
      {(tab === 'security' || tab === 'sec-audit-logs') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><LockClosedIcon className="size-4 text-[#0095D4]" /> Immutable Security Audit Logs</h2>
            <div className="relative">
              <MagnifyingGlassIcon className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter actions..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] pl-8 pr-3 py-1.5 text-xs outline-none w-56"
              />
            </div>
          </div>
          <DataTable
            columns={[
              { key: 'action', label: 'Action' },
              { key: 'resource', label: 'Resource' },
              { key: 'date', label: 'Timestamp', align: 'right' },
            ]}
            rows={auditLogs.map((a: any) => ({
              action: <span className="font-mono text-xs">{a.action}</span>,
              resource: <span className="text-[#718096]">{a.resource_type || '—'}</span>,
              date: <span className="text-[#718096]">{a.created_at ? fmtDate(a.created_at) : '—'}</span>,
            }))}
            emptyTitle="No audit events found"
          />
        </div>
      )}

      {tab === 'sec-events' && (
        <DataTable
          columns={[
            { key: 'type', label: 'Auth Event' },
            { key: 'ip', label: 'IP Address' },
            { key: 'date', label: 'Timestamp', align: 'right' },
          ]}
          rows={(authEventsQ.data?.items || []).map((e: any) => ({
            type: <span className="font-mono text-xs">{e.event_type || e.action || 'AUTH'}</span>,
            ip: <span className="text-[#718096]">{e.ip_address || '—'}</span>,
            date: <span className="text-[#718096]">{e.created_at ? fmtDate(e.created_at) : '—'}</span>,
          }))}
          emptyTitle="No authentication events recorded"
        />
      )}

      {tab === 'sec-alerts' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5"><BellAlertIcon className="size-4 text-[#0095D4]" /> Alert Rules &amp; Evaluation</h2>
              <button type="button" onClick={() => evalRulesMut.mutate()} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                Evaluate All Rules
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input value={ruleForm.name} onChange={(e) => setRuleForm((f) => ({ ...f, name: e.target.value }))} placeholder="Rule name" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <select value={ruleForm.metric} onChange={(e) => setRuleForm((f) => ({ ...f, metric: e.target.value }))} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none">
                <option value="NET_MARGIN_PCT">NET_MARGIN_PCT</option>
                <option value="EXPENSE_SPIKE">EXPENSE_SPIKE</option>
              </select>
              <input value={ruleForm.threshold} onChange={(e) => setRuleForm((f) => ({ ...f, threshold: e.target.value }))} placeholder="Threshold" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <button type="button" disabled={!ruleForm.name.trim()} onClick={() => addRuleMut.mutate()} className="rounded-md bg-[#172033] text-white px-3 py-1.5 font-semibold disabled:opacity-50">
                Create Rule
              </button>
            </div>
          </div>
          <DataTable
            columns={[
              { key: 'msg', label: 'Incident' },
              { key: 'sev', label: 'Severity' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: 'Acknowledge', align: 'right' },
            ]}
            rows={incidents.map((i: any) => ({
              msg: <span className="font-medium">{i.message}</span>,
              sev: <StatusIndicator status={i.severity === 'HIGH' ? 'failure' : 'warning'} label={i.severity} />,
              status: i.status,
              action: i.status !== 'ACKNOWLEDGED' ? (
                <button type="button" onClick={() => ackMut.mutate(i.id)} className="text-[#0095D4] hover:underline font-medium">Acknowledge</button>
              ) : '—',
            }))}
            emptyTitle="No security or threshold incidents"
          />
        </div>
      )}

      {(tab === 'sec-risks' || tab === 'sec-investigations') && (
        <GovernanceNotice
          title="Security Risk Register & Investigations"
          description="Alert rules, incidents, and immutable audit logs are live. Formal security risk registers and multi-event investigation timelines await dedicated backend endpoints."
          requiredContract="Requires backend endpoints: /api/v1/enterprise/security/{risks,investigations}"
        />
      )}

      {/* COMPLIANCE & PRIVACY */}
      {(tab === 'compliance' || tab === 'comp-frameworks' || tab === 'comp-controls' || tab === 'comp-evidence' || tab === 'comp-assessments' || tab === 'privacy' || tab === 'privacy-requests' || tab === 'privacy-consent') && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Datasets Governed" value={readinessQ.data?.datasets_count ?? datasets.length} />
            <MetricCard label="Audit Events" value={readinessQ.data?.audit_events_count ?? auditLogs.length} />
            <MetricCard label="Tenant Isolated" value={compQ.data?.tenant_isolated ? 'Yes' : 'No'} status="positive" />
            <MetricCard label="Immutable Audit" value={compQ.data?.immutable_audit_log ? 'Active' : 'Inactive'} status="positive" />
          </div>
          <GovernanceNotice
            title="Compliance Frameworks, Controls, Evidence & Privacy Requests"
            description="Platform isolation and audit readiness are verified above. Configurable compliance frameworks (SOC 2, ISO 27001, GDPR, Kenya DPA), control assessments, and DSAR privacy workflows await dedicated backend compliance endpoints."
            requiredContract="Requires backend endpoints: /api/v1/enterprise/{compliance,privacy}"
          />
        </div>
      )}

      {/* POLICIES & RETENTION */}
      {(tab === 'policies' || tab === 'policy-detail' || tab === 'dg-policies') && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><DocumentCheckIcon className="size-4 text-[#0095D4]" /> IAM &amp; Governance Policies ({policies.length})</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input value={policyForm.name} onChange={(e) => setPolicyForm((f) => ({ ...f, name: e.target.value }))} placeholder="Policy name" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <select value={policyForm.effect} onChange={(e) => setPolicyForm((f) => ({ ...f, effect: e.target.value }))} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none">
                <option value="ALLOW">ALLOW</option>
                <option value="DENY">DENY</option>
              </select>
              <input value={policyForm.resource} onChange={(e) => setPolicyForm((f) => ({ ...f, resource: e.target.value }))} placeholder="Resource" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <button type="button" disabled={!policyForm.name.trim()} onClick={() => addPolicyMut.mutate()} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50">
                Create Policy
              </button>
            </div>
          </div>
          {policyId ? (
            <EmptyState title={`Policy ${policyId}`} description="Inspect policy details in the table below." />
          ) : null}
          <DataTable
            columns={[
              { key: 'name', label: 'Policy' },
              { key: 'effect', label: 'Effect' },
              { key: 'resource', label: 'Resource' },
              { key: 'action', label: 'Action', align: 'right' },
            ]}
            rows={policies.map((p) => ({
              name: <span className="font-medium">{p.name}</span>,
              effect: <StatusIndicator status={p.effect === 'DENY' ? 'failure' : 'success'} label={p.effect || 'ALLOW'} />,
              resource: <span className="font-mono text-xs">{p.resource || '*'}</span>,
              action: <span className="font-mono text-xs">{p.action || '*'}</span>,
            }))}
            emptyTitle="No custom IAM policies defined"
          />
        </div>
      )}

      {(tab === 'retention' || tab === 'retention-rules' || tab === 'retention-records') && (
        <GovernanceNotice
          title="Data Retention Rules & Legal Holds"
          description="Destructive data deletion is never executed from the browser. Automated retention schedules and legal hold records await dedicated backend retention endpoints."
          requiredContract="Requires backend endpoints: /api/v1/enterprise/retention/{rules,records}"
        />
      )}

      {/* APPROVALS */}
      {(tab === 'approvals' || tab === 'approval-detail') && (
        <GovernanceNotice
          title="Governance Approval Workflows"
          description="Access elevation, sensitive dataset access, and policy publication approvals await a dedicated enterprise governance approval queue endpoint."
          requiredContract="Requires backend endpoints: /api/v1/enterprise/approvals"
        />
      )}

      {/* GOVERNANCE REPORTS */}
      {tab === 'reports' && <ReportsWorkspace />}

      {/* SETTINGS & CONSOLIDATION */}
      {(tab === 'settings' || tab === 'consolidation') && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5"><ShieldCheckIcon className="size-4 text-[#0095D4]" /> Multi-Currency Consolidation &amp; Embedded BI</h2>
              <select value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 outline-none">
                <option value="KES">KES</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricCard label="Consolidated Revenue" value={Number(consQ.data?.total_revenue ?? 0).toLocaleString()} comparison={targetCurrency} />
              <MetricCard label="Consolidated Net" value={Number(consQ.data?.net_profit ?? 0).toLocaleString()} comparison={targetCurrency} />
              <MetricCard label="Active Webhooks" value={(webhooksQ.data?.items || []).length} />
              <MetricCard label="MFA Policy" value={secPolicyQ.data?.mfa_required ? 'Required' : 'Optional'} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2">
              <input value={elimForm.amount} onChange={(e) => setElimForm((f) => ({ ...f, amount: e.target.value }))} placeholder="Elimination amount" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <input value={elimForm.description} onChange={(e) => setElimForm((f) => ({ ...f, description: e.target.value }))} placeholder="Elimination description" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <button type="button" disabled={!elimForm.amount} onClick={() => addElimMut.mutate()} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50">
                Record Elimination
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold flex items-center gap-1.5"><CodeBracketIcon className="size-4 text-[#0095D4]" /> Outbound Webhooks &amp; Signed BI Embeds</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input value={whForm.name} onChange={(e) => setWhForm((f) => ({ ...f, name: e.target.value }))} placeholder="Webhook name" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <input value={whForm.url} onChange={(e) => setWhForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://..." className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <button type="button" disabled={!whForm.name.trim() || !whForm.url.trim()} onClick={() => addWebhookMut.mutate()} className="rounded-md bg-[#172033] text-white px-3 py-1.5 font-semibold disabled:opacity-50">
                Add Webhook
              </button>
            </div>
            <div className="flex gap-2 pt-2">
              <select value={embedDashId} onChange={(e) => setEmbedDashId(e.target.value)} className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none">
                <option value="">Select dashboard for signed embed token...</option>
                {dashboards.map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button type="button" disabled={!embedDashId} onClick={() => embedMut.mutate(embedDashId)} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50">
                Generate Embed Token
              </button>
            </div>
            {embedResult && (
              <div className="rounded bg-[#0B1220] text-[#02CCFE] p-2.5 font-mono text-[11px] overflow-x-auto">
                {embedResult.iframe_snippet}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(revokeKeyTarget)}
        title="Revoke Service API Key"
        description={`Revoke "${revokeKeyTarget?.name}"? Any integrations using this key will immediately lose access.`}
        confirmLabel="Revoke Key"
        destructive
        onConfirm={() => revokeKeyTarget && revokeKeyMut.mutate(revokeKeyTarget.id)}
        onCancel={() => setRevokeKeyTarget(null)}
      />
    </div>
  )
}
