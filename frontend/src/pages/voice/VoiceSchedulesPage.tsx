import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Trash2 } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceSchedulesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: 'Nairobi Business Hours',
    timezone: 'Africa/Nairobi',
    mon_fri: '08:00-18:00',
    holidays: '',
    after_hours_action: 'VOICEMAIL',
    after_hours_destination: '',
    max_concurrent_calls: 10,
    timeout_seconds: 30,
    max_retries: 2,
  })

  const schedQ = useQuery({ queryKey: ['voice-schedules'], queryFn: () => voiceApi.listSchedules() })

  const addMut = useMutation({
    mutationFn: () =>
      voiceApi.createSchedule({
        name: form.name,
        timezone: form.timezone,
        business_hours: { mon_fri: form.mon_fri },
        holidays: form.holidays
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        after_hours_action: form.after_hours_action,
        after_hours_destination: form.after_hours_destination,
        max_concurrent_calls: form.max_concurrent_calls,
        timeout_seconds: form.timeout_seconds,
        max_retries: form.max_retries,
      }),
    onSuccess: () => {
      toast.ok('Schedule & concurrency rule saved')
      void qc.invalidateQueries({ queryKey: ['voice-schedules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: string) => voiceApi.deleteSchedule(id),
    onSuccess: () => {
      toast.ok('Schedule removed')
      void qc.invalidateQueries({ queryKey: ['voice-schedules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const items = schedQ.data?.items || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Schedules &amp; Policies</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Business hours, holidays, timezones, after-hours routing, concurrency limits, and retry policies.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addMut.mutate()
          }}
          className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 h-fit"
        >
          <div className="flex items-center gap-2">
            <CalendarClock className="size-4 text-[#00BFFF]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Create Availability Rule</h2>
          </div>
          <input
            required
            placeholder="Rule name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="Africa/Nairobi">Africa/Nairobi (EAT)</option>
              <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
              <option value="Africa/Johannesburg">Africa/Johannesburg (SAST)</option>
              <option value="UTC">UTC</option>
            </select>
            <input
              placeholder="Mon-Fri (08:00-18:00)"
              value={form.mon_fri}
              onChange={(e) => setForm({ ...form, mon_fri: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
          <input
            placeholder="Holidays (comma-separated YYYY-MM-DD)"
            value={form.holidays}
            onChange={(e) => setForm({ ...form, holidays: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.after_hours_action}
              onChange={(e) => setForm({ ...form, after_hours_action: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="VOICEMAIL">After-Hours: Voicemail</option>
              <option value="TRANSFER">After-Hours: Transfer</option>
              <option value="AI_AFTER_HOURS">After-Hours: AI Agent</option>
            </select>
            <input
              placeholder="After-hours destination"
              value={form.after_hours_destination}
              onChange={(e) => setForm({ ...form, after_hours_destination: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={1}
              placeholder="Concurrency"
              value={form.max_concurrent_calls}
              onChange={(e) => setForm({ ...form, max_concurrent_calls: Number(e.target.value) })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
            />
            <input
              type="number"
              min={5}
              placeholder="Timeout (s)"
              value={form.timeout_seconds}
              onChange={(e) => setForm({ ...form, timeout_seconds: Number(e.target.value) })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
            />
            <input
              type="number"
              min={0}
              placeholder="Retries"
              value={form.max_retries}
              onChange={(e) => setForm({ ...form, max_retries: Number(e.target.value) })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white py-2 font-semibold">
            Save Schedule Policy
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
            Configured Schedules ({items.length})
          </h2>
          {!items.length ? (
            <VoiceEmptyState title="No schedules configured" description="Add business hours, holidays, and concurrency caps on the left." />
          ) : (
            items.map((s: any) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#172033] dark:text-white">{s.name}</span>
                    <VoiceStatusBadge status={s.is_active ? 'ACTIVE' : 'PAUSED'} />
                  </div>
                  <p className="text-[11px] text-[#718096] mt-0.5">
                    {s.timezone} · {s.business_hours?.mon_fri || '08:00-18:00'} · Max {s.max_concurrent_calls} concurrent ·{' '}
                    {s.timeout_seconds}s timeout · {s.max_retries} retries
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => delMut.mutate(s.id)}
                  className="text-rose-500 p-1"
                  aria-label="Delete schedule"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
