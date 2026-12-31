import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Cpu,
  Download,
  FileCode2,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  Lock,
  RotateCcw,
  Scale,
  Sliders,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'
import {
  AiOverviewTab,
  ModelRoutingTab,
  PromptsTab,
  ProvidersModelsTab,
} from '@/components/flowpilot/AiConfigTabsCore'
import {
  ConfidenceApprovalsTab,
  DecisionPoliciesTab,
  SecurityGuardrailsTab,
  TestingEvaluationTab,
} from '@/components/flowpilot/AiConfigTabsGovernance'

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'providers', label: 'Providers & Models', icon: Cpu },
  { id: 'routing', label: 'Model Routing', icon: GitBranch },
  { id: 'prompts', label: 'Prompts', icon: FileCode2 },
  { id: 'policies', label: 'Decision Policies', icon: Scale },
  { id: 'confidence', label: 'Confidence & Approvals', icon: Sliders },
  { id: 'guardrails', label: 'Security & Guardrails', icon: Lock },
  { id: 'testing', label: 'Testing & Evaluation', icon: FlaskConical },
] as const

type TabId = (typeof TABS)[number]['id']

export default function FlowPilotAiConfigPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = (searchParams.get('tab') as TabId) || 'overview'
  const [historyOpen, setHistoryOpen] = useState(false)

  const overviewQ = useQuery({ queryKey: ['ai-overview'], queryFn: () => api.get<any>('/ai/configuration') })
  const providersQ = useQuery({ queryKey: ['ai-providers'], queryFn: () => api.get<{ items: any[] }>('/ai/providers') })
  const modelsQ = useQuery({ queryKey: ['ai-models'], queryFn: () => api.get<{ items: any[] }>('/ai/models') })
  const routingQ = useQuery({ queryKey: ['ai-routing'], queryFn: () => api.get<{ items: any[] }>('/ai/routing') })
  const promptsQ = useQuery({ queryKey: ['ai-prompts'], queryFn: () => api.get<{ items: any[] }>('/ai/prompts') })
  const policiesQ = useQuery({ queryKey: ['ai-policies'], queryFn: () => api.get<{ items: any[] }>('/ai/policies') })
  const refundPolQ = useQuery({
    queryKey: ['fp-policies'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/policies'),
  })
  const thresholdsQ = useQuery({ queryKey: ['ai-thresholds'], queryFn: () => api.get<any>('/ai/thresholds') })
  const guardrailsQ = useQuery({ queryKey: ['ai-guardrails'], queryFn: () => api.get<any>('/ai/guardrails') })
  const evalsQ = useQuery({ queryKey: ['ai-evaluations'], queryFn: () => api.get<{ items: any[] }>('/ai/evaluations') })
  const historyQ = useQuery({
    queryKey: ['ai-history'],
    queryFn: () => api.get<{ items: any[] }>('/ai/configuration/history'),
    enabled: historyOpen,
  })

  const restoreMut = useMutation({
    mutationFn: (id: string) => api.post(`/ai/configuration/history/${id}/restore`, {}),
    onSuccess: () => {
      toast.ok('Configuration restored as a new version')
      void qc.invalidateQueries({ queryKey: ['ai-overview'] })
      void qc.invalidateQueries({ queryKey: ['ai-thresholds'] })
      void qc.invalidateQueries({ queryKey: ['ai-guardrails'] })
      void qc.invalidateQueries({ queryKey: ['ai-history'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const setTab = (tab: TabId) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  const exportConfig = () => {
    const payload = {
      environment: overviewQ.data?.environment || 'production',
      routing: routingQ.data?.items || [],
      thresholds: thresholdsQ.data || {},
      guardrails: guardrailsQ.data || {},
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'aqivo-ai-configuration.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const env = overviewQ.data?.environment || 'production'
  const lastUpdated = overviewQ.data?.last_updated_at

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">AI Configuration</h1>
            <span className="rounded-full border border-[#0095D4]/30 bg-[#0095D4]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[#0095D4]">
              {env}
            </span>
          </div>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Manage AI providers, model behavior, automation policies, and decision controls.
            {lastUpdated && ` · Last updated ${new Date(lastUpdated).toLocaleString()}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <History className="size-3.5" />
            Configuration History
          </button>
          <button
            type="button"
            onClick={() => setTab('testing')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <FlaskConical className="size-3.5" />
            Test Configuration
          </button>
        </div>
      </div>

      {/* Secondary 8-Tab Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px">
        {TABS.map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <AiOverviewTab overview={overviewQ.data} onSelectTab={(t) => setTab(t as TabId)} />
      )}
      {activeTab === 'providers' && (
        <ProvidersModelsTab providers={providersQ.data?.items || []} models={modelsQ.data?.items || []} />
      )}
      {activeTab === 'routing' && <ModelRoutingTab rules={routingQ.data?.items || []} />}
      {activeTab === 'prompts' && <PromptsTab prompts={promptsQ.data?.items || []} />}
      {activeTab === 'policies' && (
        <DecisionPoliciesTab
          policies={policiesQ.data?.items || []}
          refundPolicies={refundPolQ.data?.items || []}
        />
      )}
      {activeTab === 'confidence' && thresholdsQ.data && (
        <ConfidenceApprovalsTab thresholdsData={thresholdsQ.data} />
      )}
      {activeTab === 'guardrails' && guardrailsQ.data && (
        <SecurityGuardrailsTab guardrailsData={guardrailsQ.data} />
      )}
      {activeTab === 'testing' && (
        <TestingEvaluationTab
          evaluations={evalsQ.data?.items || []}
          prompts={promptsQ.data?.items || []}
        />
      )}

      {/* Configuration History & Audit Drawer */}
      <ApprovalDrawer
        open={historyOpen}
        title="AI Configuration History & Audit"
        subtitle="Non-destructive versioned revisions — restoring creates a new version"
        onClose={() => setHistoryOpen(false)}
      >
        <div className="space-y-3 text-xs">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={exportConfig}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <Download className="size-3.5" /> Export JSON
            </button>
          </div>
          {(historyQ.data?.items || []).map((rev) => (
            <div key={rev.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#172033] dark:text-white">
                  {rev.config_type} ({rev.previous_version} → {rev.new_version})
                </span>
                <button
                  type="button"
                  onClick={() => restoreMut.mutate(rev.id)}
                  disabled={restoreMut.isPending}
                  className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <RotateCcw className="size-3" /> Restore
                </button>
              </div>
              <p className="text-[11px] text-[#718096]">{rev.change_description}</p>
              <p className="text-[10px] text-[#718096]">
                {rev.created_at ? new Date(rev.created_at).toLocaleString() : ''} · {rev.publication_status}
              </p>
            </div>
          ))}
          {(historyQ.data?.items || []).length === 0 && (
            <p className="py-8 text-center text-[#718096]">No configuration revisions recorded yet.</p>
          )}
        </div>
      </ApprovalDrawer>
    </div>
  )
}
