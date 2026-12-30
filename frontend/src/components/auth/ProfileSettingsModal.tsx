import { useEffect, useState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useAuth } from '@/features/auth/AuthContext'

interface ProfileSettingsModalProps {
  open: boolean
  onClose: () => void
  productLabel: string
  onLogout?: () => void | Promise<void>
}

export function ProfileSettingsModal({ open, onClose, productLabel, onLogout }: ProfileSettingsModalProps) {
  const { me, updateProfile } = useAuth()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [locale, setLocale] = useState('en')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open && me?.user) {
      setFullName(me.user.full_name || '')
      setPhone(me.user.phone || '')
      setLocale(me.user.locale || 'en')
      setSaved(false)
      setError(null)
    }
  }, [open, me])

  if (!open) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      await updateProfile({
        full_name: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
        locale,
      })
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Profile Settings</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{productLabel} Account</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile settings"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <XMarkIcon className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Email</label>
            <input
              type="email"
              value={me?.user.email || ''}
              disabled
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-slate-500 dark:text-slate-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2 text-slate-900 dark:text-white focus:border-[#0095D4] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+2547..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2 text-slate-900 dark:text-white focus:border-[#0095D4] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Language</label>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2 text-slate-900 dark:text-white focus:border-[#0095D4] focus:outline-none"
            >
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </select>
          </div>

          {error && <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>}
          {saved && <p className="text-[11px] text-emerald-600 dark:text-emerald-400">Profile updated.</p>}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
            {onLogout ? (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="rounded-lg border border-rose-200 dark:border-rose-500/30 px-3 py-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
              >
                Log out
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-1.5 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] disabled:opacity-60 px-3.5 py-1.5 font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
