import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Shield, Trash2, UserPlus, Users } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceLoadingState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

const ROLES = ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT_MANAGER', 'ANALYST']

export default function VoiceTeamPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    email: '',
    full_name: '',
    role: 'ANALYST',
    custom_permissions: '',
  })

  const teamQ = useQuery({ queryKey: ['voice-team'], queryFn: () => voiceApi.listTeam() })
  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => voiceApi.listAgents() })

  const inviteMut = useMutation({
    mutationFn: () =>
      voiceApi.inviteTeamMember({
        email: form.email,
        full_name: form.full_name,
        role: form.role,
        custom_permissions: form.custom_permissions
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast.ok('Team invitation sent')
      setForm({ email: '', full_name: '', role: 'ANALYST', custom_permissions: '' })
      void qc.invalidateQueries({ queryKey: ['voice-team'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      voiceApi.updateTeamMember(id, payload),
    onSuccess: () => {
      toast.ok('Member updated')
      void qc.invalidateQueries({ queryKey: ['voice-team'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: string) => voiceApi.removeTeamMember(id),
    onSuccess: () => {
      toast.ok('Member removed')
      void qc.invalidateQueries({ queryKey: ['voice-team'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const items = teamQ.data?.items || []
  const rolesMap = teamQ.data?.roles || {}

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Team &amp; Access Control</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Invite operators, assign roles (Owner, Admin, Supervisor, Agent Manager, Analyst), and restrict agent/campaign access.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-4 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <UserPlus className="size-4 text-[#0095D4]" /> Invite Team Member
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
              placeholder="Work email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              placeholder="Full name"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace('_', ' ')}
                </option>
              ))}
            </select>
            <input
              placeholder="Custom permissions (comma-separated, e.g. voice:export)"
              value={form.custom_permissions}
              onChange={(e) => setForm({ ...form, custom_permissions: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <button
              type="submit"
              disabled={inviteMut.isPending}
              className="w-full rounded-lg bg-[#0095D4] hover:bg-[#0082ba] text-white font-semibold py-2"
            >
              {inviteMut.isPending ? 'Sending...' : 'Send Invitation'}
            </button>
          </form>

          <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10 space-y-1.5">
            <p className="font-semibold text-[#172033] dark:text-white flex items-center gap-1">
              <Shield className="size-3.5 text-[#00BFFF]" /> Role Matrix
            </p>
            {Object.entries(rolesMap).map(([role, perms]) => (
              <div key={role} className="text-[11px] text-[#718096]">
                <strong className="text-[#172033] dark:text-slate-200">{role}:</strong> {perms.join(', ')}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <Users className="size-4 text-[#0095D4]" /> Members ({items.length})
          </h2>
          {teamQ.isLoading ? (
            <VoiceLoadingState message="Loading team..." />
          ) : !items.length ? (
            <VoiceEmptyState title="No team members invited" description="Invite supervisors, agent managers, and analysts to collaborate securely." />
          ) : (
            <div className="space-y-2.5">
              {items.map((m: any) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#172033] dark:text-white">{m.full_name || m.email}</span>
                      <VoiceStatusBadge status={m.status} />
                    </div>
                    <p className="text-[11px] text-[#718096] mt-0.5">
                      {m.email} · Custom: {(m.custom_permissions || []).join(', ') || 'Default role'} · Agents: {(m.allowed_agent_ids || []).length || 'All'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={m.role}
                      onChange={(e) => patchMut.mutate({ id: m.id, payload: { role: e.target.value } })}
                      aria-label="Member role"
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                    <select
                      value={(m.allowed_agent_ids || [])[0] || ''}
                      onChange={(e) =>
                        patchMut.mutate({
                          id: m.id,
                          payload: { allowed_agent_ids: e.target.value ? [e.target.value] : [] },
                        })
                      }
                      aria-label="Restrict agent access"
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1"
                    >
                      <option value="">All Agents</option>
                      {(agentsQ.data?.items || []).map((a) => (
                        <option key={a.id} value={a.id}>Only: {a.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        patchMut.mutate({
                          id: m.id,
                          payload: { status: m.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE' },
                        })
                      }
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium"
                    >
                      {m.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => delMut.mutate(m.id)}
                      aria-label="Remove member"
                      className="rounded-lg border border-rose-200 dark:border-rose-500/30 p-1.5 text-rose-600"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
