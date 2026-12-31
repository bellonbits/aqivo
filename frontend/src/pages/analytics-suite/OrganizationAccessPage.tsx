import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BuildingOffice2Icon,
  UsersIcon,
  GlobeAltIcon,
  ShieldCheckIcon,
  PlusIcon,
  Cog6ToothIcon,
  KeyIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useBusiness } from '@/hooks/useBusiness'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  DataTable,
  StatusIndicator,
  ConfigurationDrawer,
} from '@/components/analytics/AnalyticsUI'

const ALL_MODULES = [
  'overview',
  'financials',
  'sales_expenses',
  'ingestion',
  'forecasting',
  'reports',
  'ai_assistant',
  'organization',
]

export type OrgTab = 'structure' | 'currencies' | 'access' | 'roles' | 'settings' | 'audit'

const ROLE_MATRIX = [
  { role: 'BUSINESS_OWNER', label: 'Organization Owner', perms: ['org:read', 'org:write', 'members:manage', 'finance:read', 'finance:write', 'reports:read', 'reports:export'] },
  { role: 'BUSINESS_ADMIN', label: 'Administrator', perms: ['org:read', 'org:write', 'members:manage', 'finance:read', 'finance:write', 'reports:read', 'reports:export'] },
  { role: 'BUSINESS_MANAGER', label: 'Finance / Analytics Manager', perms: ['org:read', 'finance:read', 'finance:write', 'reports:read', 'reports:export'] },
  { role: 'SALES', label: 'Commercial Analyst', perms: ['org:read', 'reports:read'] },
  { role: 'EDITOR', label: 'BI Editor', perms: ['org:read', 'reports:read', 'reports:export'] },
  { role: 'STAFF', label: 'Report Viewer', perms: ['org:read', 'reports:read'] },
]

function tabFromPath(pathname: string): OrgTab {
  if (pathname.endsWith('/members') || pathname.endsWith('/invitations')) return 'access'
  if (pathname.endsWith('/roles') || pathname.endsWith('/permissions')) return 'roles'
  if (pathname.endsWith('/profile') || pathname.endsWith('/settings')) return 'settings'
  if (pathname.endsWith('/activity')) return 'audit'
  return 'structure'
}

export default function OrganizationAccessPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { business } = useBusiness()
  const loc = useLocation()
  const [tab, setTab] = useState<OrgTab>(() => tabFromPath(loc.pathname))

  useEffect(() => {
    setTab(tabFromPath(loc.pathname))
  }, [loc.pathname])

  const [branchForm, setBranchForm] = useState({ name: '', code: '', city: '', currency: 'KES', is_headquarters: false })
  const [wsForm, setWsForm] = useState({ name: '', currency: 'KES', country_code: 'KE', city: '' })
  const [deptForm, setDeptForm] = useState({ name: '', code: '', cost_center: '' })
  const [rateForm, setRateForm] = useState({ base_currency: 'USD', quote_currency: 'KES', rate: '129.50' })
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'BUSINESS_MANAGER' })
  const [scopeMember, setScopeMember] = useState<any | null>(null)
  const [scopeBranchId, setScopeBranchId] = useState('')
  const [scopeDeptId, setScopeDeptId] = useState('')
  const [scopeModules, setScopeModules] = useState<string[]>(ALL_MODULES)

  const workspacesQ = useQuery({ queryKey: ['org-workspaces'], queryFn: () => api.get<{ items: any[] }>('/org/workspaces') })
  const branchesQ = useQuery({ queryKey: ['org-branches'], queryFn: () => api.get<{ items: any[] }>('/org/branches') })
  const deptsQ = useQuery({ queryKey: ['org-depts'], queryFn: () => api.get<{ items: any[] }>('/org/departments') })
  const ratesQ = useQuery({ queryKey: ['org-currencies'], queryFn: () => api.get<{ items: any[] }>('/org/currencies') })
  const membersQ = useQuery({ queryKey: ['org-members'], queryFn: () => api.get<{ items: any[] }>('/org/members') })
  const invitesQ = useQuery({ queryKey: ['org-invites'], queryFn: () => api.get<{ items: any[] }>('/org/invitations') })
  const auditQ = useQuery({ queryKey: ['org-audit'], queryFn: () => api.get<{ items: any[] }>('/org/audit-logs', { limit: 25 }) })

  const createWorkspace = useMutation({
    mutationFn: () => api.post('/org/workspaces', wsForm),
    onSuccess: () => {
      toast.ok('Organization / workspace created')
      setWsForm({ name: '', currency: 'KES', country_code: 'KE', city: '' })
      void qc.invalidateQueries({ queryKey: ['org-workspaces'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createBranch = useMutation({
    mutationFn: () => api.post('/org/branches', branchForm),
    onSuccess: () => {
      toast.ok('Branch created')
      setBranchForm({ name: '', code: '', city: '', currency: 'KES', is_headquarters: false })
      void qc.invalidateQueries({ queryKey: ['org-branches'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createDept = useMutation({
    mutationFn: () => api.post('/org/departments', deptForm),
    onSuccess: () => {
      toast.ok('Department created')
      setDeptForm({ name: '', code: '', cost_center: '' })
      void qc.invalidateQueries({ queryKey: ['org-depts'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createRate = useMutation({
    mutationFn: () => api.post('/org/currencies', rateForm),
    onSuccess: () => {
      toast.ok('Exchange rate saved')
      void qc.invalidateQueries({ queryKey: ['org-currencies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const sendInvite = useMutation({
    mutationFn: () => api.post('/org/invitations', inviteForm),
    onSuccess: () => {
      toast.ok('Invitation created')
      setInviteForm({ email: '', role: 'BUSINESS_MANAGER' })
      void qc.invalidateQueries({ queryKey: ['org-invites'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const saveScopeMut = useMutation({
    mutationFn: () =>
      api.patch(`/org/members/${scopeMember.id}/scope`, {
        branch_id: scopeBranchId || null,
        department_id: scopeDeptId || null,
        allowed_modules: scopeModules,
      }),
    onSuccess: () => {
      toast.ok('Member RBAC scope updated')
      setScopeMember(null)
      void qc.invalidateQueries({ queryKey: ['org-members'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const branches = branchesQ.data?.items ?? []
  const depts = deptsQ.data?.items ?? []
  const rates = ratesQ.data?.items ?? []
  const members = membersQ.data?.items ?? []
  const invites = invitesQ.data?.items ?? []
  const auditLogs = auditQ.data?.items ?? []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Organization, Tenants & RBAC"
        description="Manage multi-branch subsidiaries, departments, FX exchange rates, role-based access, and tenant audit logs."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Branches & Subsidiaries" value={branches.length} comparison="Tenant-isolated units" />
        <MetricCard label="Departments" value={depts.length} comparison="Cost-center mappings" />
        <MetricCard label="FX Currency Pairs" value={rates.length} comparison="Reporting rates" />
        <MetricCard label="Members & Invites" value={`${members.length} / ${invites.length}`} comparison="RBAC scoped" status="positive" />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {(
          [
            { id: 'structure', label: 'Branches & Departments', Icon: BuildingOffice2Icon },
            { id: 'currencies', label: 'FX Currency Rates', Icon: GlobeAltIcon },
            { id: 'access', label: 'Members & Invitations', Icon: UsersIcon },
            { id: 'roles', label: 'Roles & Permissions', Icon: KeyIcon },
            { id: 'settings', label: 'Profile & Settings', Icon: Cog6ToothIcon },
            { id: 'audit', label: 'Tenant Audit Log', Icon: ShieldCheckIcon },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id
                ? 'bg-[#0095D4] text-white'
                : 'text-[#718096] hover:bg-white dark:hover:bg-white/5 hover:text-[#172033] dark:hover:text-white'
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'structure' && (
        <div className="space-y-5">
          {/* Organizations & Workspaces */}
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                  Organizations &amp; Workspaces ({workspacesQ.data?.items?.length ?? 0})
                </h2>
                <p className="text-[11px] text-[#718096]">
                  Create isolated multi-tenant organizations with default headquarters and currency settings.
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createWorkspace.mutate()
              }}
              className="grid grid-cols-1 md:grid-cols-5 gap-2.5"
            >
              <input
                required
                placeholder="Organization / Workspace name"
                value={wsForm.name}
                onChange={(e) => setWsForm({ ...wsForm, name: e.target.value })}
                className="md:col-span-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                placeholder="Currency (KES, USD)"
                value={wsForm.currency}
                onChange={(e) => setWsForm({ ...wsForm, currency: e.target.value.toUpperCase() })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                placeholder="City (e.g. Nairobi)"
                value={wsForm.city}
                onChange={(e) => setWsForm({ ...wsForm, city: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <button
                type="submit"
                disabled={createWorkspace.isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-2 text-xs font-medium disabled:opacity-50"
              >
                <PlusIcon className="size-3.5" />
                {createWorkspace.isPending ? 'Creating...' : 'Create Workspace'}
              </button>
            </form>
            {(workspacesQ.data?.items?.length ?? 0) > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                {workspacesQ.data!.items.map((w: any) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-white">{w.name}</p>
                      <p className="text-[11px] text-[#718096]">
                        {w.currency} · {w.role} {w.city ? `· ${w.city}` : ''}
                      </p>
                    </div>
                    {w.is_current && <StatusIndicator status="success" label="Active" />}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
          {/* Branches */}
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Branches &amp; Subsidiaries</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createBranch.mutate()
              }}
              className="grid grid-cols-2 gap-2.5"
            >
              <input
                required
                placeholder="Branch name (e.g. Nairobi HQ)"
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                required
                placeholder="Code (e.g. NBO-HQ)"
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                placeholder="City"
                value={branchForm.city}
                onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                placeholder="Currency (KES, USD...)"
                value={branchForm.currency}
                onChange={(e) => setBranchForm({ ...branchForm, currency: e.target.value.toUpperCase() })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <label className="col-span-2 flex items-center gap-2 text-xs text-[#718096]">
                <input
                  type="checkbox"
                  checked={branchForm.is_headquarters}
                  onChange={(e) => setBranchForm({ ...branchForm, is_headquarters: e.target.checked })}
                />
                Set as headquarters
              </label>
              <button
                type="submit"
                disabled={createBranch.isPending}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 text-xs font-medium"
              >
                <PlusIcon className="size-3.5" />
                Add Branch
              </button>
            </form>

            <DataTable
              columns={[
                { key: 'name', label: 'Branch' },
                { key: 'city', label: 'City' },
                { key: 'currency', label: 'Currency', align: 'right' },
                { key: 'hq', label: 'Type', align: 'right' },
              ]}
              rows={branches.map((b) => ({
                name: (
                  <div>
                    <p className="font-medium">{b.name}</p>
                    <p className="text-[10px] font-mono text-[#718096]">{b.code}</p>
                  </div>
                ),
                city: b.city || '—',
                currency: <span className="font-mono font-semibold">{b.currency}</span>,
                hq: (
                  <StatusIndicator
                    status={b.is_headquarters ? 'success' : 'neutral'}
                    label={b.is_headquarters ? 'HQ' : 'Branch'}
                  />
                ),
              }))}
              emptyTitle="No branches created yet"
            />
          </div>

          {/* Departments */}
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Departments &amp; Cost Centers</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createDept.mutate()
              }}
              className="grid grid-cols-3 gap-2.5"
            >
              <input
                required
                placeholder="Department name"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                required
                placeholder="Code (e.g. FIN)"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <input
                placeholder="Cost center"
                value={deptForm.cost_center}
                onChange={(e) => setDeptForm({ ...deptForm, cost_center: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <button
                type="submit"
                disabled={createDept.isPending}
                className="col-span-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] py-2 text-xs font-medium"
              >
                <PlusIcon className="size-3.5" />
                Add Department
              </button>
            </form>

            <DataTable
              columns={[
                { key: 'name', label: 'Department' },
                { key: 'code', label: 'Code' },
                { key: 'cc', label: 'Cost Center', align: 'right' },
              ]}
              rows={depts.map((d) => ({
                name: <span className="font-medium">{d.name}</span>,
                code: <span className="font-mono text-[11px]">{d.code}</span>,
                cc: <span className="text-[#718096]">{d.cost_center || '—'}</span>,
              }))}
              emptyTitle="No departments created yet"
            />
          </div>
        </div>
        </div>
      )}

      {tab === 'currencies' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Multi-Currency Exchange Rates</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createRate.mutate()
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
          >
            <input
              required
              placeholder="Base (e.g. USD)"
              value={rateForm.base_currency}
              onChange={(e) => setRateForm({ ...rateForm, base_currency: e.target.value.toUpperCase() })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              placeholder="Quote (e.g. KES)"
              value={rateForm.quote_currency}
              onChange={(e) => setRateForm({ ...rateForm, quote_currency: e.target.value.toUpperCase() })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              type="number"
              step="0.0001"
              placeholder="Rate"
              value={rateForm.rate}
              onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={createRate.isPending}
              className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 text-xs font-medium"
            >
              Save FX Rate
            </button>
          </form>

          <DataTable
            columns={[
              { key: 'pair', label: 'Currency Pair' },
              { key: 'rate', label: 'Exchange Rate', align: 'right' },
              { key: 'source', label: 'Source', align: 'right' },
            ]}
            rows={rates.map((r) => ({
              pair: <span className="font-mono font-semibold">{r.base_currency} &rarr; {r.quote_currency}</span>,
              rate: <span className="tabular-nums font-semibold">{r.rate}</span>,
              source: <StatusIndicator status="neutral" label={r.source || 'manual'} />,
            }))}
            emptyTitle="No exchange rates configured"
          />
        </div>
      )}

      {tab === 'access' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Team Invitations &amp; Roles</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendInvite.mutate()
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                required
                type="email"
                placeholder="teammate@company.com"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                className="flex-1 min-w-[180px] rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
              />
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
              >
                <option value="BUSINESS_ADMIN">Business Admin</option>
                <option value="BUSINESS_MANAGER">Business Manager</option>
                <option value="BUSINESS_STAFF">Business Staff</option>
              </select>
              <button
                type="submit"
                disabled={sendInvite.isPending}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 text-xs font-medium"
              >
                Send Invite
              </button>
            </form>

            <DataTable
              columns={[
                { key: 'email', label: 'Invitee' },
                { key: 'role', label: 'Role' },
                { key: 'status', label: 'Status', align: 'right' },
              ]}
              rows={invites.map((inv) => ({
                email: <span className="font-medium">{inv.email}</span>,
                role: <span className="font-mono text-[10px]">{inv.role}</span>,
                status: (
                  <StatusIndicator
                    status={inv.status === 'ACCEPTED' ? 'success' : 'warning'}
                    label={inv.status}
                  />
                ),
              }))}
              emptyTitle="No pending invitations"
            />
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Active Members</h2>
            <DataTable
              columns={[
                { key: 'member', label: 'User' },
                { key: 'role', label: 'Role' },
                { key: 'scope', label: 'RBAC Scope', align: 'right' },
              ]}
              rows={members.map((m) => ({
                member: (
                  <div>
                    <p className="font-medium">{m.full_name || m.email}</p>
                    <p className="text-[11px] text-[#718096]">{m.email}</p>
                  </div>
                ),
                role: <StatusIndicator status="neutral" label={m.role} />,
                scope: (
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMember(m)
                      setScopeBranchId(m.branch_id || '')
                      setScopeDeptId(m.department_id || '')
                      setScopeModules(m.allowed_modules || ALL_MODULES)
                    }}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:border-[#0095D4]"
                  >
                    Configure Scope
                  </button>
                ),
              }))}
              emptyTitle="No active members"
            />
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <DataTable
          columns={[
            { key: 'action', label: 'Action' },
            { key: 'resource', label: 'Resource' },
            { key: 'timestamp', label: 'Timestamp', align: 'right' },
          ]}
          rows={auditLogs.map((a) => ({
            action: <span className="font-mono text-[11px] font-semibold">{a.action}</span>,
            resource: <span className="text-[#718096]">{a.resource_type} {a.resource_id ? `(${String(a.resource_id).slice(0, 8)})` : ''}</span>,
            timestamp: <span className="text-[11px] text-[#718096]">{fmtDate(a.created_at)}</span>,
          }))}
          emptyTitle="No audit events recorded"
        />
      )}

      {tab === 'roles' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">System Roles &amp; Backend Permission Matrix</h2>
            <p className="text-[11px] text-[#718096]">
              Authoritative server-side RBAC permissions enforced on every tenant API route. Use Members &amp; Invitations to customize per-member module scopes.
            </p>
          </div>
          <DataTable
            columns={[
              { key: 'role', label: 'Role Identifier' },
              { key: 'label', label: 'Display Name' },
              { key: 'perms', label: 'Granted Permissions' },
            ]}
            rows={ROLE_MATRIX.map((r) => ({
              role: <span key={r.role} className="font-mono text-[11px] font-semibold text-[#0095D4]">{r.role}</span>,
              label: <span className="font-medium text-[#172033] dark:text-white">{r.label}</span>,
              perms: (
                <div className="flex flex-wrap gap-1">
                  {r.perms.map((p) => (
                    <span key={p} className="rounded bg-[#F7F9FC] dark:bg-white/10 px-2 py-0.5 font-mono text-[10px]">
                      {p}
                    </span>
                  ))}
                </div>
              ),
            }))}
            emptyTitle="No roles defined"
          />
        </div>
      )}

      {tab === 'settings' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Organization Profile &amp; Localization</h2>
            <p className="text-[11px] text-[#718096]">Active tenant configuration persisted in the platform directory.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">Organization Name</p>
              <p className="mt-1 font-semibold text-[#172033] dark:text-white">{business?.name || 'Aqivo Analytics'}</p>
            </div>
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">Reporting Currency</p>
              <p className="mt-1 font-semibold text-[#172033] dark:text-white">{business?.currency || 'KES'}</p>
            </div>
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">Timezone &amp; Country</p>
              <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                {business?.timezone || 'Africa/Nairobi'} · {business?.country_code || 'KE'}
              </p>
            </div>
          </div>
        </div>
      )}

      <ConfigurationDrawer
        open={Boolean(scopeMember)}
        title={scopeMember ? `RBAC Scope — ${scopeMember.full_name || scopeMember.email}` : 'RBAC Scope'}
        subtitle="Restrict member access to specific branches, departments, and intelligence modules."
        onClose={() => setScopeMember(null)}
      >
        {scopeMember && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Branch Restriction</label>
              <select
                value={scopeBranchId}
                onChange={(e) => setScopeBranchId(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Department Restriction</label>
              <select
                value={scopeDeptId}
                onChange={(e) => setScopeDeptId(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
              >
                <option value="">All Departments</option>
                {depts.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Allowed Modules</label>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_MODULES.map((mod) => {
                  const checked = scopeModules.includes(mod)
                  return (
                    <label key={mod} className="flex items-center gap-2 rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setScopeModules((prev) => (checked ? prev.filter((x) => x !== mod) : [...prev, mod]))
                        }
                      />
                      <span className="capitalize">{mod.replace('_', ' ')}</span>
                    </label>
                  )
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => saveScopeMut.mutate()}
              disabled={saveScopeMut.isPending}
              className="w-full rounded-md bg-[#0095D4] text-white py-2 font-semibold"
            >
              Save RBAC Scope
            </button>
          </div>
        )}
      </ConfigurationDrawer>
    </div>
  )
}
