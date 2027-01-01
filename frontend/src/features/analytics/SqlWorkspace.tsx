import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Editor from '@monaco-editor/react'
import { Play, Save, Search, Database, Clock, Download, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import { useTheme } from '@/context/ThemeContext'
import { useToast } from '@/hooks/useToast'
import { DataTable, StatusIndicator, SaveDialog, ErrorState } from '@/components/analytics/AnalyticsUI'

const SCHEMA_TABLES = [
  {
    name: 'tenant_records',
    columns: [
      { name: 'record_type', type: 'VARCHAR' },
      { name: 'external_id', type: 'VARCHAR' },
      { name: 'category', type: 'VARCHAR' },
      { name: 'amount', type: 'NUMERIC' },
      { name: 'currency', type: 'VARCHAR' },
      { name: 'amount_usd', type: 'NUMERIC' },
      { name: 'occurred_at', type: 'TIMESTAMP' },
      { name: 'validation_status', type: 'VARCHAR' },
      { name: 'normalized_payload', type: 'JSON' },
    ],
  },
]

export default function SqlWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()
  const { theme } = useTheme()

  const [sqlText, setSqlText] = useState(
    'SELECT record_type, category, SUM(amount_usd) AS total_usd, COUNT(*) AS rows_cnt\nFROM tenant_records\nGROUP BY record_type, category\nORDER BY total_usd DESC'
  )
  const [sqlResult, setSqlResult] = useState<any>(null)
  const [sqlError, setSqlError] = useState<string | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [resultSearch, setResultSearch] = useState('')
  const [page, setPage] = useState(0)
  const pageSize = 15

  const savedQ = useQuery({ queryKey: ['bi-saved-queries'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/queries') })
  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const fieldsQ = useQuery({ queryKey: ['field-registry', 'sql'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/fields') })

  const runSql = useMutation({
    mutationFn: (saveName?: string) =>
      api.post<any>('/analytics-bi/queries/execute', {
        sql: sqlText,
        save_name: saveName || undefined,
      }),
    onSuccess: (res, saveName) => {
      setSqlError(null)
      setSqlResult(res)
      setPage(0)
      if (saveName) {
        setSaveOpen(false)
        void qc.invalidateQueries({ queryKey: ['bi-saved-queries'] })
      }
      toast.ok(`Executed in ${res.duration_ms} ms (${res.row_count} rows)`)
    },
    onError: (e: Error) => {
      setSqlError(e.message)
      toast.err(e.message)
    },
  })

  const formatSql = () => {
    const formatted = sqlText
      .replace(/\s+/g, ' ')
      .replace(/\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT)\b/gi, '\n$1')
      .trim()
    setSqlText(formatted)
  }

  const filteredRows = useMemo(() => {
    const raw = sqlResult?.rows || []
    if (!resultSearch.trim()) return raw
    const q = resultSearch.toLowerCase()
    return raw.filter((r: any) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q)))
  }, [sqlResult?.rows, resultSearch])

  const pagedRows = useMemo(() => {
    return filteredRows.slice(page * pageSize, (page + 1) * pageSize)
  }, [filteredRows, page])

  const exportCsv = () => {
    if (!sqlResult?.rows?.length) return
    const cols: string[] = sqlResult.columns
    const csv = [cols.join(','), ...sqlResult.rows.map((r: any) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'aqivo-sql-results.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
      {/* LEFT SIDEBAR: Schema & Saved Queries */}
      <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5 space-y-4 h-fit">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-2 flex items-center gap-1.5">
            <Database className="size-3.5 text-[#0095D4]" /> Available Schema
          </p>
          {SCHEMA_TABLES.map((t) => (
            <div key={t.name} className="space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#172033] dark:text-white">{t.name}</p>
              <div className="pl-2 border-l border-[#E7ECF2] dark:border-white/10 space-y-0.5">
                {t.columns.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setSqlText((prev) => `${prev} ${c.name}`)}
                    className="flex w-full items-center justify-between py-0.5 text-[11px] text-[#718096] hover:text-[#0095D4]"
                  >
                    <span className="font-mono">{c.name}</span>
                    <span className="text-[9px] uppercase">{c.type}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {(fieldsQ.data?.items || []).length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#172033] dark:text-white">
                normalized_payload fields ({fieldsQ.data?.items.length})
              </p>
              <div className="pl-2 border-l border-[#E7ECF2] dark:border-white/10 space-y-0.5 max-h-48 overflow-y-auto">
                {(fieldsQ.data?.items || []).map((f: any, idx: number) => (
                  <button
                    key={`${f.dataset_id}-${f.name}-${idx}`}
                    type="button"
                    onClick={() => setSqlText((prev) => `${prev} normalized_payload->>'${f.name}'`)}
                    className="flex w-full items-center justify-between py-0.5 text-[11px] text-[#718096] hover:text-[#0095D4]"
                    title={`Dataset: ${f.dataset_name}`}
                  >
                    <span className="font-mono truncate">{f.name}</span>
                    <span className="text-[9px] uppercase shrink-0 ml-1">{f.data_type}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {(dsQ.data?.items || []).length > 0 && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5">Datasets</p>
            <div className="space-y-1">
              {(dsQ.data?.items || []).map((d) => (
                <div key={d.id} className="text-[11px] font-medium truncate text-[#172033] dark:text-slate-300">
                  {d.name} ({d.row_count})
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
            <Clock className="size-3" /> Saved Queries ({(savedQ.data?.items || []).length})
          </p>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {(savedQ.data?.items || []).map((q: any) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setSqlText(q.sql_text)}
                className="block w-full text-left rounded px-2 py-1.5 bg-[#F7F9FC] dark:bg-white/5 hover:border-[#0095D4] border border-transparent text-[11px] font-medium truncate"
              >
                {q.name}
              </button>
            ))}
            {(savedQ.data?.items || []).length === 0 && (
              <p className="text-[11px] text-[#718096]">No saved queries yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* MAIN EDITOR + RESULTS */}
      <div className="lg:col-span-9 space-y-4">
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7ECF2] dark:border-white/10 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm">SQL Editor</span>
              <StatusIndicator status="neutral" label="Read-Only Guarded CTE" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={formatSql}
                className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#718096] hover:text-[#172033] dark:hover:text-white"
              >
                <Sparkles className="size-3" /> Format
              </button>
              <button
                type="button"
                onClick={() => setSaveOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#718096] hover:text-[#172033] dark:hover:text-white"
              >
                <Save className="size-3" /> Save
              </button>
              <button
                type="button"
                onClick={() => runSql.mutate(undefined)}
                disabled={runSql.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
              >
                <Play className="size-3" /> {runSql.isPending ? 'Executing...' : 'Run Query'}
              </button>
            </div>
          </div>

          <div className="h-56 w-full">
            <Editor
              height="100%"
              defaultLanguage="sql"
              theme={theme === 'dark' ? 'vs-dark' : 'vs'}
              value={sqlText}
              onChange={(v) => setSqlText(v || '')}
              options={{
                minimap: { enabled: false },
                fontSize: 12,
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
        </div>

        {sqlError && <ErrorState message={sqlError} onRetry={() => runSql.mutate(undefined)} />}

        {sqlResult && (
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <StatusIndicator status="success" label="Succeeded" />
                <span className="text-[11px] text-[#718096]">
                  {filteredRows.length} rows &middot; {sqlResult.duration_ms} ms
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="size-3 text-[#718096] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    value={resultSearch}
                    onChange={(e) => {
                      setResultSearch(e.target.value)
                      setPage(0)
                    }}
                    placeholder="Search results..."
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] pl-7 pr-2.5 py-1 text-[11px] outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium"
                >
                  <Download className="size-3" /> CSV
                </button>
              </div>
            </div>

            <DataTable
              columns={sqlResult.columns.map((c: string) => ({ key: c, label: c }))}
              rows={pagedRows}
              emptyTitle="Query returned 0 rows"
            />

            {filteredRows.length > pageSize && (
              <div className="flex items-center justify-between text-[11px] text-[#718096]">
                <span>
                  Page {page + 1} of {Math.ceil(filteredRows.length / pageSize)}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={(page + 1) * pageSize >= filteredRows.length}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <SaveDialog
        open={saveOpen}
        title="Save SQL Query"
        placeholder="e.g. Monthly Revenue Breakdown"
        onSave={(name) => runSql.mutate(name)}
        onClose={() => setSaveOpen(false)}
      />
    </div>
  )
}
