import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Mail, Plus, RefreshCw, Search, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

const TEAM_TABS = [
  { id: 'members', label: 'Members' },
  { id: 'teams', label: 'Teams' },
  { id: 'roles', label: 'Roles & Permissions' },
  { id: 'invitations', label: 'Invitations' },
  { id: 'activity', label: 'Access Activity' },
] as const

export function TeamPermissionsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { pathname } = useLocation()
  const basePath = pathname.startsWith('/automate') ? '/automate' : '/flowpilot'

  const [tab, setTab] = useState<(typeof TEAM_TABS)[number]['id']>('members')
  const [search, setSearch] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [showTeamModal, setShowTeamModal] = useState(false)
  const [inviteForm, setInviteForm] = useState({ email: '', role_name: 'VIEWER', expires_days: 7 })
  const [teamForm, setTeamForm] = useState({ name: '', description: '' })
  const [roleForm, setRoleForm] = useState<{ name: string; description: string; permissions: string[] }>({
    name: '',
    description: '',
    permissions: [],
  })

  const membersQ = useQuery({
    queryKey: ['team-members', search],
    queryFn: () => api.get<{ summary: any; items: any[] }>(`/team/members?search=${encodeURIComponent(search)}`),
  })
  const memberDetailQ = useQuery({
    queryKey: ['team-member-detail', selectedMemberId],
    queryFn: () => api.get<any>(`/team/members/${selectedMemberId}`),
    enabled: Boolean(selectedMemberId),
  })
  const teamsQ = useQuery({
    queryKey: ['team-teams'],
    queryFn: () => api.get<{ items: any[] }>('/team/teams'),
  })
  const rolesQ = useQuery({
    queryKey: ['team-roles'],
    queryFn: () => api.get<{ items: any[] }>('/team/roles'),
  })
  const permsQ = useQuery({
    queryKey: ['team-perms'],
    queryFn: () => api.get<{ modules: string[]; actions: string[] }>('/team/permissions'),
  })
  const invsQ = useQuery({
    queryKey: ['team-invitations'],
    queryFn: () => api.get<{ items: any[] }>('/team/invitations'),
  })
  const actQ = useQuery({
    queryKey: ['team-activity'],
    queryFn: () => api.get<{ items: any[] }>('/team/activity'),
  })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['team-members'] })
    void qc.invalidateQueries({ queryKey: ['team-teams'] })
    void qc.invalidateQueries({ queryKey: ['team-roles'] })
    void qc.invalidateQueries({ queryKey: ['team-invitations'] })
    void qc.invalidateQueries({ queryKey: ['team-activity'] })
    if (selectedMemberId) void qc.invalidateQueries({ queryKey: ['team-member-detail', selectedMemberId] })
  }

  const inviteMut = useMutation({
    mutationFn: () => api.post('/team/invitations', inviteForm),
    onSuccess: () => {
      toast.ok('Invitation sent')
      setShowInvite(false)
      setInviteForm({ email: '', role_name: 'VIEWER', expires_days: 7 })
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const resendInvMut = useMutation({
    mutationFn: (id: string) => api.post(`/team/invitations/${id}/resend`, {}),
    onSuccess: () => {
      toast.ok('Invitation resent')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeInvMut = useMutation({
    mutationFn: (id: string) => api.del(`/team/invitations/${id}`),
    onSuccess: () => {
      toast.ok('Invitation revoked')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createTeamMut = useMutation({
    mutationFn: () => api.post('/team/teams', teamForm),
    onSuccess: () => {
      toast.ok('Team created')
      setShowTeamModal(false)
      setTeamForm({ name: '', description: '' })
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const patchMemberMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) => api.patch(`/team/members/${id}`, body),
    onSuccess: () => {
      toast.ok('Member updated')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const suspendMut = useMutation({
    mutationFn: (id: string) => api.post(`/team/members/${id}/suspend`, {}),
    onSuccess: () => {
      toast.ok('Member suspended & sessions revoked')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reactivateMut = useMutation({
    mutationFn: (id: string) => api.post(`/team/members/${id}/reactivate`, {}),
    onSuccess: () => {
      toast.ok('Member reactivated')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createRoleMut = useMutation({
    mutationFn: () => api.post('/team/roles', roleForm),
    onSuccess: () => {
      toast.ok('Custom role created')
      setRoleForm({ name: '', description: '', permissions: [] })
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const togglePerm = (code: string) => {
    setRoleForm((f) => ({
      ...f,
      permissions: f.permissions.includes(code) ? f.permissions.filter((p) => p !== code) : [...f.permissions, code],
    }))
  }

  const s = membersQ.data?.summary || {}
  const members = membersQ.data?.items || []
  const teams = teamsQ.data?.items || []
  const roles = rolesQ.data?.items || []
  const modules = permsQ.data?.modules || []
  const actions = permsQ.data?.actions || []
  const invitations = invsQ.data?.items || []
  const activity = actQ.data?.items || []
  const md = memberDetailQ.data

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Team</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Manage workspace members, roles, permissions, and team access boundaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-48"
            />
          </div>
          <button
            type="button"
            onClick={invalidate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className="size-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowTeamModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <Users className="size-3.5" /> Create Team
          </button>
          <button
            type="button"
            onClick={() => setShowInvite(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <UserPlus className="size-3.5" /> Invite Member
          </button>
        </div>
      </div>

      {/* Overview KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        {[
          { label: 'Total Members', value: s.total_members ?? 0 },
          { label: 'Active Members', value: s.active_members ?? 0 },
          { label: 'Pending Invitations', value: s.pending_invitations ?? 0 },
          { label: 'Suspended Members', value: s.suspended_members ?? 0 },
          { label: 'Teams', value: s.teams ?? 0 },
          { label: 'Administrators', value: s.administrators ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5">
            <p className="text-[11px] text-[#718096]">{k.label}</p>
            <p className="mt-1 text-lg font-semibold text-[#172033] dark:text-white">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px text-xs">
        {TEAM_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 border-b-2 px-3 py-2 font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Tab 1: Members */}
      {tab === 'members' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Member</th>
                <th className="py-2.5 px-3">Email</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Teams</th>
                <th className="py-2.5 px-3">MFA</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {members.map((m) => (
                <tr
                  key={m.id}
                  onClick={() => setSelectedMemberId(m.id)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition"
                >
                  <td className="py-2.5 px-4 font-semibold text-[#172033] dark:text-white">{m.full_name}</td>
                  <td className="py-2.5 px-3 text-[#718096]">{m.email}</td>
                  <td className="py-2.5 px-3">
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold">
                      {m.role}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {(m.teams || []).map((t: any) => t.name).join(', ') || '—'}
                  </td>
                  <td className="py-2.5 px-3">{m.mfa_enabled ? 'Enabled' : 'Off'}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.is_active ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Teams */}
      {tab === 'teams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {teams.map((t) => (
            <div key={t.id} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm text-[#172033] dark:text-white">{t.name}</h3>
                <span className="rounded-full bg-[#0095D4]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0095D4]">
                  {t.member_count} members
                </span>
              </div>
              <p className="text-[#718096]">{t.description || 'Operational team queue'}</p>
            </div>
          ))}
          {teams.length === 0 && (
            <p className="col-span-full py-10 text-center text-[#718096]">No teams created yet. Click &ldquo;Create Team&rdquo;.</p>
          )}
        </div>
      )}

      {/* Tab 3: Roles & Granular Permission Matrix */}
      {tab === 'roles' && (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {roles.map((r) => (
              <div key={r.id} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#172033] dark:text-white">{r.name}</span>
                  <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px]">
                    {r.is_system ? 'System' : 'Custom'}
                  </span>
                </div>
                <p className="text-[11px] text-[#718096]">{r.description}</p>
                <p className="font-mono text-[10px] text-[#0095D4] truncate">{(r.permissions || []).join(', ')}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-[#0095D4]" />
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Create Custom Role &amp; Permission Matrix</h2>
              </div>
              <button
                type="button"
                disabled={!roleForm.name.trim() || createRoleMut.isPending}
                onClick={() => createRoleMut.mutate()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
              >
                <Plus className="size-3.5" /> Save Custom Role
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="Custom role name (e.g. AP_AUDITOR)"
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
              <input
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder="Role description"
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                    <th className="py-2 pr-3">Module</th>
                    {actions.map((a) => (
                      <th key={a} className="py-2 px-2 capitalize text-center">
                        {a}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {modules.map((mod) => (
                    <tr key={mod}>
                      <td className="py-2 pr-3 font-mono font-semibold">{mod}</td>
                      {actions.map((act) => {
                        const code = `${mod}:${act}`
                        return (
                          <td key={code} className="py-2 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={roleForm.permissions.includes(code)}
                              onChange={() => togglePerm(code)}
                            />
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Invitations */}
      {tab === 'invitations' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Expires</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {invitations.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2.5 px-4 font-semibold flex items-center gap-1.5">
                    <Mail className="size-3.5 text-[#0095D4]" /> {inv.email}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{inv.role_name}</td>
                  <td className="py-2.5 px-3">{inv.status}</td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {inv.expires_at ? new Date(inv.expires_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => resendInvMut.mutate(inv.id)}
                      className="rounded border px-2 py-0.5 hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      Resend
                    </button>
                    {inv.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => revokeInvMut.mutate(inv.id)}
                        className="rounded border border-rose-300 text-rose-600 px-2 py-0.5"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {invitations.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#718096]">
                    No invitations sent yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 5: Access Activity */}
      {tab === 'activity' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-[#0095D4]" /> Access &amp; RBAC Activity
            </h2>
            <Link to={`${basePath}/audit`} className="text-[#0095D4] font-medium hover:underline">
              Full Audit Log →
            </Link>
          </div>
          <div className="space-y-1.5">
            {activity.map((a) => (
              <div key={a.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span className="font-mono font-semibold">{a.action}</span>
                <span className="text-[10px] text-[#718096]">
                  {a.created_at ? new Date(a.created_at).toLocaleString() : ''}
                </span>
              </div>
            ))}
            {activity.length === 0 && <p className="py-6 text-center text-[#718096]">No access events recorded yet.</p>}
          </div>
        </div>
      )}

      {/* Member Detail Drawer */}
      <ApprovalDrawer
        open={Boolean(selectedMemberId)}
        title={md ? md.full_name : 'Member Details'}
        subtitle={md ? `${md.email} · ${md.role} · ${md.status}` : undefined}
        onClose={() => setSelectedMemberId(null)}
      >
        {md && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5">
              <div>
                <label className="text-[10px] text-[#718096]">Change Role</label>
                <select
                  value={md.role}
                  onChange={(e) => patchMemberMut.mutate({ id: md.id, body: { role: e.target.value } })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2 py-1.5"
                >
                  {['OWNER', 'ADMIN', 'OPERATIONS_MANAGER', 'CUSTOMER_SUPPORT', 'FINANCE', 'REVIEWER', 'DEVELOPER', 'VIEWER'].map(
                    (r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-[#718096]">Assign Team</label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) patchMemberMut.mutate({ id: md.id, body: { team_id: e.target.value } })
                  }}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2 py-1.5"
                >
                  <option value="">Select team...</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5 space-y-1.5">
              <p className="font-semibold">Effective Permissions</p>
              <div className="flex flex-wrap gap-1">
                {(md.effective_permissions || []).map((p: string) => (
                  <span key={p} className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 font-mono text-[10px]">
                    {p}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              {md.status === 'ACTIVE' ? (
                <button
                  type="button"
                  onClick={() => suspendMut.mutate(md.id)}
                  className="rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 font-semibold"
                >
                  Suspend Member
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => reactivateMut.mutate(md.id)}
                  className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-semibold"
                >
                  Reactivate Member
                </button>
              )}
            </div>
          </div>
        )}
      </ApprovalDrawer>

      {/* Invite Modal */}
      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-6 space-y-4 text-xs">
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Invite Organization Member</h2>
            <input
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder="colleague@company.com"
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            />
            <select
              value={inviteForm.role_name}
              onChange={(e) => setInviteForm({ ...inviteForm, role_name: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              {['ADMIN', 'OPERATIONS_MANAGER', 'CUSTOMER_SUPPORT', 'FINANCE', 'REVIEWER', 'DEVELOPER', 'VIEWER'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowInvite(false)} className="rounded-lg border px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                disabled={!inviteForm.email.trim() || inviteMut.isPending}
                onClick={() => inviteMut.mutate()}
                className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold"
              >
                Send Invitation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Team Modal */}
      {showTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-6 space-y-4 text-xs">
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Create Team</h2>
            <input
              value={teamForm.name}
              onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
              placeholder="Team name (e.g. Finance Operations)"
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            />
            <textarea
              rows={2}
              value={teamForm.description}
              onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
              placeholder="Responsibilities..."
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTeamModal(false)} className="rounded-lg border px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                disabled={!teamForm.name.trim() || createTeamMut.isPending}
                onClick={() => createTeamMut.mutate()}
                className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold"
              >
                Create Team
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default TeamPermissionsPage
