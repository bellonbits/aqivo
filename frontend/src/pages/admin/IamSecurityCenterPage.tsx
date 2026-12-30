import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FileClock,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { iamApi } from '@/lib/iamApi'
import { useToast } from '@/hooks/useToast'

type TabKey = 'sessions' | 'users' | 'roles' | 'auth' | 'audit' | 'policies'

const TABS: Array<{ key: TabKey; label: string; Icon: any }> = [
  { key: 'sessions', label: 'Active Sessions', Icon: Laptop },
  { key: 'users', label: 'Users & Members', Icon: Users },
  { key: 'roles', label: 'Roles & Permissions', Icon: KeyRound },
  { key: 'auth', label: 'Authentication & MFA', Icon: Lock },
  { key: 'audit', label: 'Audit Logs', Icon: FileClock },
  { key: 'policies', label: 'Security Policies', Icon: ShieldAlert },
]

export default function IamSecurityCenterPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<TabKey>('sessions')

  const [inviteForm, setInviteForm] = useState({ email: '', role_name: 'Member' })
  const [roleForm, setRoleForm] = useState({ name: '', scope: 'ORGANIZATION', permissions: [] as string[] })
  const [policyForm, setPolicyForm] = useState({ name: '', effect: 'DENY', action_pattern: 'billing.manage', require_mfa: true })
  const [secForm, setSecForm] = useState<Record<string, any>>({})

  const sessionsQ = useQuery({ queryKey: ['iam-sessions'], queryFn: () => iamApi.listSessions(true) })
  const usersQ = useQuery({ queryKey: ['iam-users'], queryFn: () => iamApi.listUsers() })
  const rolesQ = useQuery({ queryKey: ['iam-roles'], queryFn: () => iamApi.listRoles() })
  const permsQ = useQuery({ queryKey: ['iam-perms'], queryFn: () => iamApi.listPermissions() })
  const mfaQ = useQuery({ queryKey: ['iam-mfa'], queryFn: () => iamApi.listMfa() })
  const authEvQ = useQuery({ queryKey: ['iam-auth-events'], queryFn: () => iamApi.listAuthEvents() })
  const auditQ = useQuery({ queryKey: ['iam-audit'], queryFn: () => iamApi.listAuditLogs() })
  const policiesQ = useQuery({ queryKey: ['iam-policies'], queryFn: () => iamApi.listPolicies() })
  const secPolQ = useQuery({ queryKey: ['iam-sec-pol'], queryFn: () => iamApi.getSecurityPolicy() })

  const revokeSess = useMutation({
    mutationFn: (id: string) => iamApi.revokeSession(id),
    onSuccess: () => {
      toast.ok('Session revoked')
      void qc.invalidateQueries({ queryKey: ['iam-sessions'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeAll = useMutation({
    mutationFn: () => iamApi.revokeAllSessions(),
    onSuccess: (res) => {
      toast.ok(`Signed out ${res.revoked_count} active session(s)`)
      void qc.invalidateQueries({ queryKey: ['iam-sessions'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const inviteMut = useMutation({
    mutationFn: () => iamApi.createInvitation(inviteForm),
    onSuccess: () => {
      toast.ok('Invitation created')
      setInviteForm({ email: '', role_name: 'Member' })
      void qc.invalidateQueries({ queryKey: ['iam-users'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createRoleMut = useMutation({
    mutationFn: () => iamApi.createRole(roleForm),
    onSuccess: () => {
      toast.ok('Custom role created')
      setRoleForm({ name: '', scope: 'ORGANIZATION', permissions: [] })
      void qc.invalidateQueries({ queryKey: ['iam-roles'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const enrollMfaMut = useMutation({
    mutationFn: () => iamApi.enrollMfa({ method_type: 'TOTP', label: 'Authenticator App' }),
    onSuccess: (res) => {
      toast.ok(`MFA enrolled (Secret: ${res.provisioning_secret})`)
      void qc.invalidateQueries({ queryKey: ['iam-mfa'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createAbacMut = useMutation({
    mutationFn: () =>
      iamApi.createPolicy({
        name: policyForm.name,
        effect: policyForm.effect,
        action_pattern: policyForm.action_pattern,
        conditions: policyForm.require_mfa ? { require_mfa: true } : {},
      }),
    onSuccess: () => {
      toast.ok('Access policy saved')
      setPolicyForm({ name: '', effect: 'DENY', action_pattern: 'billing.manage', require_mfa: true })
      void qc.invalidateQueries({ queryKey: ['iam-policies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const saveSecPolMut = useMutation({
    mutationFn: () =>
      iamApi.updateSecurityPolicy({
        max_concurrent_sessions: secForm.max_concurrent_sessions ?? secPolQ.data?.max_concurrent_sessions ?? 5,
        idle_timeout_minutes: secForm.idle_timeout_minutes ?? secPolQ.data?.idle_timeout_minutes ?? 60,
        absolute_timeout_minutes: secForm.absolute_timeout_minutes ?? secPolQ.data?.absolute_timeout_minutes ?? 1440,
        mfa_required: secForm.mfa_required ?? secPolQ.data?.mfa_required ?? false,
        sso_enabled: secForm.sso_enabled ?? secPolQ.data?.sso_enabled ?? false,
      }),
    onSuccess: () => {
      toast.ok('Security policy updated')
      void qc.invalidateQueries({ queryKey: ['iam-sec-pol'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="size-5 text-[#0095D4]" /> Aqivo Identity &amp; Access Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Centralized sessions, device tracking, granular RBAC, ABAC policies, MFA, and immutable audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => revokeAll.mutate()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
        >
          <LogOut className="size-3.5" /> Sign Out All Devices
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-white/10 pb-2 text-xs">
        {TABS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === key
                ? 'bg-[#0095D4] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* 1. Active Sessions */}
      {tab === 'sessions' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Active &amp; Recent Sessions</h2>
          <div className="space-y-2.5">
            {(sessionsQ.data?.items || []).map((s: any) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-3.5">
                <div className="flex items-start gap-3">
                  {s.device_type === 'Mobile' ? <Smartphone className="size-4 text-[#0095D4] mt-0.5" /> : <Laptop className="size-4 text-[#0095D4] mt-0.5" />}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {s.browser} on {s.os} ({s.device_type})
                      </span>
                      {s.is_current && (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Current Device
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.status === 'ACTIVE' ? 'bg-sky-500/10 text-[#0095D4]' : 'bg-rose-500/10 text-rose-600'}`}>
                        {s.status}
                      </span>
                      {s.is_suspicious && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          Suspicious Activity
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      IP: {s.ip_address} · {s.location} · Product: {s.product_code}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Login: {s.created_at ? new Date(s.created_at).toLocaleString() : '—'} · Last activity:{' '}
                      {s.last_activity_at ? new Date(s.last_activity_at).toLocaleString() : '—'} · Expires:{' '}
                      {s.expires_at ? new Date(s.expires_at).toLocaleString() : '—'}
                    </p>
                  </div>
                </div>
                {s.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => revokeSess.mutate(s.id)}
                    className="rounded-lg border border-rose-200 dark:border-rose-500/30 px-2.5 py-1 font-medium text-rose-600"
                  >
                    Revoke Session
                  </button>
                )}
              </div>
            ))}
            {!sessionsQ.data?.items?.length && <p className="py-8 text-center text-slate-400">No sessions recorded yet.</p>}
          </div>
        </div>
      )}

      {/* 2. Users & Members */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <UserPlus className="size-4 text-[#0095D4]" /> Invite Member
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                inviteMut.mutate()
              }}
              className="space-y-2.5"
            >
              <input
                type="email"
                placeholder="colleague@company.com"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <select
                value={inviteForm.role_name}
                onChange={(e) => setInviteForm({ ...inviteForm, role_name: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="Organization Admin">Organization Admin</option>
                <option value="Workspace Admin">Workspace Admin</option>
                <option value="Manager">Manager</option>
                <option value="Member">Member</option>
                <option value="Viewer">Viewer</option>
              </select>
              <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
                Send Invitation
              </button>
            </form>
          </div>
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Organization Users ({usersQ.data?.users?.length ?? 0})</h2>
            <div className="space-y-2">
              {(usersQ.data?.users || []).map((u: any) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-white/5 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{u.full_name || u.email}</p>
                    <p className="text-[11px] text-slate-500">{u.email} · Role: {u.membership_role}</p>
                  </div>
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {u.is_active ? 'ACTIVE' : 'DISABLED'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. Roles & Permissions */}
      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Create Custom Role</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createRoleMut.mutate()
              }}
              className="space-y-3"
            >
              <input
                placeholder="Role name (e.g. Finance Auditor)"
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <select
                value={roleForm.scope}
                onChange={(e) => setRoleForm({ ...roleForm, scope: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="ORGANIZATION">Organization Scope</option>
                <option value="WORKSPACE">Workspace Scope</option>
              </select>
              <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto border border-slate-200 dark:border-white/10 rounded-lg p-2.5">
                {(permsQ.data?.items || []).map((p: any) => (
                  <label key={p.code} className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={roleForm.permissions.includes(p.code)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...roleForm.permissions, p.code]
                          : roleForm.permissions.filter((x) => x !== p.code)
                        setRoleForm({ ...roleForm, permissions: next })
                      }}
                    />
                    <span>{p.code}</span>
                  </label>
                ))}
              </div>
              <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
                Create Role
              </button>
            </form>
          </div>
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">System &amp; Custom Roles</h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(rolesQ.data?.items || []).map((r: any) => (
                <div key={r.id} className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">{r.name}</span>
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                      {r.scope} {r.is_system ? '· SYSTEM' : '· CUSTOM'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{(r.permissions || []).join(', ')}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. Authentication & MFA */}
      {tab === 'auth' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Multi-Factor Authentication (MFA)</h2>
              <button type="button" onClick={() => enrollMfaMut.mutate()} className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                Enroll TOTP
              </button>
            </div>
            {(mfaQ.data?.items || []).map((m: any) => (
              <div key={m.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span>{m.method_type} · {m.label}</span>
                <span className="font-semibold text-emerald-600">{m.is_verified ? 'Verified' : 'Pending'}</span>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Authentication History</h2>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {(authEvQ.data?.items || []).map((ev: any) => (
                <div key={ev.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <span><strong>{ev.event_type}</strong> · {ev.ip_address}</span>
                  <span className="text-[10px] font-semibold">{ev.risk_level}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. Audit Logs */}
      {tab === 'audit' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Immutable Security &amp; Admin Audit Logs</h2>
          {(auditQ.data?.items || []).map((a: any) => (
            <div key={a.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
              <span><strong>{a.action}</strong> · {a.resource_type} {a.resource_id}</span>
              <span className="text-slate-400">{a.created_at ? new Date(a.created_at).toLocaleString() : ''}</span>
            </div>
          ))}
        </div>
      )}

      {/* 6. Security Policies */}
      {tab === 'policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Session &amp; SSO Security Policy</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                saveSecPolMut.mutate()
              }}
              className="space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Max Concurrent Sessions</span>
                  <input type="number" value={secForm.max_concurrent_sessions ?? secPolQ.data?.max_concurrent_sessions ?? 5} onChange={(e) => setSecForm({ ...secForm, max_concurrent_sessions: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5" />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Idle Timeout (mins)</span>
                  <input type="number" value={secForm.idle_timeout_minutes ?? secPolQ.data?.idle_timeout_minutes ?? 60} onChange={(e) => setSecForm({ ...secForm, idle_timeout_minutes: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5" />
                </label>
              </div>
              <label className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span>Require MFA Organization-wide</span>
                <input type="checkbox" checked={secForm.mfa_required ?? secPolQ.data?.mfa_required ?? false} onChange={(e) => setSecForm({ ...secForm, mfa_required: e.target.checked })} />
              </label>
              <label className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span>Enable Enterprise SSO (OIDC / SAML)</span>
                <input type="checkbox" checked={secForm.sso_enabled ?? secPolQ.data?.sso_enabled ?? false} onChange={(e) => setSecForm({ ...secForm, sso_enabled: e.target.checked })} />
              </label>
              <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
                Save Security Policy
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">ABAC Conditional Access Policies</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createAbacMut.mutate()
              }}
              className="space-y-2"
            >
              <input placeholder="Policy name" value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5" required />
              <div className="flex gap-2">
                <input placeholder="Action pattern (e.g. billing.manage)" value={policyForm.action_pattern} onChange={(e) => setPolicyForm({ ...policyForm, action_pattern: e.target.value })} className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5" />
                <button type="submit" className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">Add Rule</button>
              </div>
            </form>
            <div className="space-y-1.5">
              {(policiesQ.data?.items || []).map((p: any) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <span><strong>{p.effect}</strong> {p.name} ({p.action_pattern})</span>
                  <button type="button" onClick={() => iamApi.deletePolicy(p.id).then(() => qc.invalidateQueries({ queryKey: ['iam-policies'] }))} className="text-rose-600">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
