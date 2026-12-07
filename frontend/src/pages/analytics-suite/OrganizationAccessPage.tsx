import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BuildingOffice2Icon,
  UsersIcon,
  GlobeAltIcon,
  ShieldCheckIcon,
  PlusIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'

export default function OrganizationAccessPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const [branchForm, setBranchForm] = useState({ name: '', code: '', city: '', currency: 'KES', is_headquarters: false })
  const [deptForm, setDeptForm] = useState({ name: '', code: '', cost_center: '' })
  const [rateForm, setRateForm] = useState({ base_currency: 'USD', quote_currency: 'KES', rate: '129.50' })
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'BUSINESS_MANAGER' })

  const branchesQ = useQuery({ queryKey: ['org-branches'], queryFn: () => api.get<{ items: any[] }>('/org/branches') })
  const deptsQ = useQuery({ queryKey: ['org-depts'], queryFn: () => api.get<{ items: any[] }>('/org/departments') })
  const ratesQ = useQuery({ queryKey: ['org-currencies'], queryFn: () => api.get<{ items: any[] }>('/org/currencies') })
  const membersQ = useQuery({ queryKey: ['org-members'], queryFn: () => api.get<{ items: any[] }>('/org/members') })
  const invitesQ = useQuery({ queryKey: ['org-invites'], queryFn: () => api.get<{ items: any[] }>('/org/invitations') })
  const auditQ = useQuery({ queryKey: ['org-audit'], queryFn: () => api.get<{ items: any[] }>('/org/audit-logs', { limit: 15 }) })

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Organization &amp; Access Management</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Manage branches, departments, exchange rates, role-based invitations, and audit logs.
        </p>
      </div>

      {/* Branches + Departments */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Branches */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BuildingOffice2Icon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">Branches &amp; Subsidiaries</h2>
          </div>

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
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              placeholder="Code (e.g. NBO-HQ)"
              value={branchForm.code}
              onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              placeholder="City"
              value={branchForm.city}
              onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <div className="flex gap-2">
              <input
                placeholder="Currency"
                value={branchForm.currency}
                onChange={(e) => setBranchForm({ ...branchForm, currency: e.target.value })}
                className="w-20 rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
              />
              <button
                type="submit"
                disabled={createBranch.isPending}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#111315] dark:bg-[#0a74cc] px-3 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <PlusIcon className="size-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {(branchesQ.data?.items ?? []).map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="font-bold">{b.name}</span>{' '}
                  <span className="text-slate-500 font-mono">({b.code})</span>
                </div>
                <span className="rounded-full bg-white dark:bg-white/10 px-2.5 py-0.5 font-semibold">{b.currency}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Departments */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <UsersIcon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">Departments &amp; Cost Centers</h2>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              createDept.mutate()
            }}
            className="grid grid-cols-3 gap-2.5"
          >
            <input
              required
              placeholder="Name (e.g. Finance)"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              placeholder="Code (FIN)"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={createDept.isPending}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#111315] dark:bg-[#0a74cc] px-3 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <PlusIcon className="size-3.5" />
              <span>Add Dept</span>
            </button>
          </form>

          <div className="space-y-2">
            {(deptsQ.data?.items ?? []).map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3.5 py-2.5 text-xs">
                <span className="font-bold">{d.name}</span>
                <span className="font-mono text-slate-500">{d.code}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Currency + Invitations */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <GlobeAltIcon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">Multi-Currency Exchange Rates</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createRate.mutate()
            }}
            className="grid grid-cols-4 gap-2"
          >
            <input
              required
              value={rateForm.base_currency}
              onChange={(e) => setRateForm({ ...rateForm, base_currency: e.target.value })}
              placeholder="USD"
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              value={rateForm.quote_currency}
              onChange={(e) => setRateForm({ ...rateForm, quote_currency: e.target.value })}
              placeholder="KES"
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              required
              value={rateForm.rate}
              onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })}
              placeholder="129.50"
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#0a74cc] px-3 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Save
            </button>
          </form>
          <div className="space-y-1.5">
            {(ratesQ.data?.items ?? []).slice(0, 5).map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs">
                <span className="font-bold">
                  1 {r.base_currency} = {Number(r.rate).toFixed(4)} {r.quote_currency}
                </span>
                <span className="text-slate-500">{r.source}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">Team Invitations &amp; Members</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendInvite.mutate()
            }}
            className="grid grid-cols-[1.4fr_1fr_auto] gap-2"
          >
            <input
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder="colleague@company.com"
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <select
              value={inviteForm.role}
              onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="BUSINESS_ADMIN">Admin</option>
              <option value="BUSINESS_MANAGER">Manager</option>
              <option value="SALES">Sales</option>
              <option value="STAFF">Staff</option>
            </select>
            <button type="submit" className="rounded-xl bg-[#111315] dark:bg-[#0a74cc] px-4 py-2 text-xs font-bold text-white cursor-pointer">
              Invite
            </button>
          </form>
          <div className="space-y-1.5 text-xs">
            {(membersQ.data?.items ?? []).map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2">
                <div>
                  <span className="font-bold">{m.full_name}</span>{' '}
                  <span className="text-slate-500">({m.email})</span>
                </div>
                <span className="rounded-full bg-white dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold">{m.role}</span>
              </div>
            ))}
            {(invitesQ.data?.items ?? []).slice(0, 4).map((inv) => (
              <div key={inv.id} className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 dark:border-white/15 px-3 py-2">
                <span>{inv.email}</span>
                <span className="text-[10px] font-bold uppercase text-[#0a74cc]">{inv.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6">
        <h2 className="text-base font-bold mb-3">Security &amp; Organization Audit Trail</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-slate-500">
                <th className="py-2">Action</th>
                <th className="py-2">Target</th>
                <th className="py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(auditQ.data?.items ?? []).map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 font-mono font-semibold text-[#0a74cc] dark:text-[#7fb7ff]">{a.action}</td>
                  <td className="py-2.5">{a.target_type}</td>
                  <td className="py-2.5 text-slate-500">{a.created_at ? fmtDate(a.created_at) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
