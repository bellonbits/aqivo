import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowUpTrayIcon, CheckBadgeIcon, PlayIcon, SparklesIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { invalidateDatasetDependentQueries } from '@/lib/syncInvalidation'
import { useToast } from '@/hooks/useToast'
import { DataTable, StatusIndicator } from '@/components/analytics/AnalyticsUI'

interface SchemaCol {
  column: string
  inferred_type: string
  non_null_count: number
  sample: string
}

interface ColumnRule {
  sourceCol: string
  targetField: string
  dataType: string
  required: boolean
  ignore: boolean
}

const DOMAIN_CATEGORIES: Record<string, Array<{ label: string; recordType: string }>> = {
  Financial: [
    { label: 'Revenue', recordType: 'REVENUE' },
    { label: 'Expenses', recordType: 'EXPENSE' },
    { label: 'Transactions', recordType: 'TRANSACTION' },
    { label: 'Invoices', recordType: 'INVOICE' },
    { label: 'Payments', recordType: 'PAYMENT' },
    { label: 'Accounts Receivable', recordType: 'RECEIVABLE' },
    { label: 'Accounts Payable', recordType: 'PAYABLE' },
    { label: 'Budgets', recordType: 'BUDGET' },
  ],
  'Sales and Commercial': [
    { label: 'Sales', recordType: 'SALES' },
    { label: 'Orders', recordType: 'ORDER' },
    { label: 'Customers', recordType: 'CUSTOMER' },
    { label: 'Leads', recordType: 'LEAD' },
    { label: 'Products', recordType: 'PRODUCT' },
    { label: 'Services', recordType: 'SERVICE' },
  ],
  Marketing: [
    { label: 'Campaigns', recordType: 'CAMPAIGN' },
    { label: 'Marketing Performance', recordType: 'MARKETING' },
    { label: 'Marketing Spend', recordType: 'EXPENSE' },
  ],
  Operations: [
    { label: 'Inventory', recordType: 'INVENTORY' },
    { label: 'Suppliers', recordType: 'SUPPLIER' },
    { label: 'Operational Performance', recordType: 'OPERATIONS' },
  ],
  'Human Resources': [
    { label: 'Employees', recordType: 'EMPLOYEE' },
    { label: 'HR Records', recordType: 'HR' },
    { label: 'Payroll', recordType: 'PAYROLL' },
  ],
  'Customer Intelligence': [
    { label: 'Customer Profiles', recordType: 'CUSTOMER' },
    { label: 'Support Tickets', recordType: 'SUPPORT' },
  ],
  Other: [
    { label: 'General Business Data', recordType: 'GENERAL' },
    { label: 'Custom Dataset', recordType: 'CUSTOM' },
  ],
}

const DATA_TYPES = [
  'string',
  'integer',
  'decimal',
  'boolean',
  'date',
  'datetime',
  'currency',
  'percentage',
  'email',
  'url',
  'json',
  'categorical',
]

function inferDefaultType(inferred: string, colName: string): string {
  const low = colName.toLowerCase()
  if (low.includes('email')) return 'email'
  if (low.includes('url') || low.includes('website')) return 'url'
  if (low.endsWith('_pct') || low.includes('percent')) return 'percentage'
  if (low.endsWith('_kes') || low.endsWith('_usd') || low.endsWith('_eur') || low.endsWith('_gbp') || /price|sales|revenue|cost|profit|discount/.test(low)) return 'currency'
  if (low.includes('order_id') || low.includes('customer_id') || low.endsWith('_id')) return 'string'
  if (inferred.toLowerCase().includes('date')) return 'date'
  if (inferred.toLowerCase().includes('int')) return 'integer'
  if (inferred.toLowerCase().includes('num') || inferred.toLowerCase().includes('dec') || inferred.toLowerCase().includes('float')) return 'decimal'
  if (inferred.toLowerCase().includes('bool')) return 'boolean'
  return 'string'
}

interface AiAnalyzeResult {
  engine: string
  domain: string
  record_type: string
  summary: string
  issues: string[]
  columns: Array<{
    source_col: string
    target_field: string
    data_type: string
    required: boolean
    cleaning_action: string
  }>
}

const AI_DOMAIN_MAP: Record<string, string> = {
  financial: 'Financial',
  sales_commercial: 'Sales and Commercial',
  marketing: 'Marketing',
  operations_hr: 'Human Resources',
  product_analytics: 'Customer Intelligence',
  general: 'Other',
}

function mapAiType(dt: string): string {
  const norm = dt.toLowerCase()
  if (norm === 'float') return 'decimal'
  return DATA_TYPES.includes(norm) ? norm : 'string'
}

export function UniversalImportCard() {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [lastUpload, setLastUpload] = useState<{
    dataset_id?: string
    record_type?: string
    semantic_mapping_complete?: boolean
    missing_mappings?: string[]
    stages?: Record<string, boolean>
  } | null>(null)
  const [primaryMeasure, setPrimaryMeasure] = useState<string>('')

  const [file, setFile] = useState<File | null>(null)
  const [domain, setDomain] = useState<string>('Sales and Commercial')
  const [subCategory, setSubCategory] = useState<string>('CUSTOMER')
  const [customType, setCustomType] = useState<string>('')
  const [datasetName, setDatasetName] = useState<string>('')
  const [datasetDesc, setDatasetDesc] = useState<string>('')

  const [fileSchema, setFileSchema] = useState<{ filename: string; total_rows: number; columns: SchemaCol[] } | null>(null)
  const [rules, setRules] = useState<ColumnRule[]>([])
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalyzeResult | null>(null)
  const [validationResult, setValidationResult] = useState<{
    total_rows: number
    valid_rows: number
    duplicate_rows: number
    error_rows: number
    errors: Array<{ row: number; error: string }>
    sample_mapped: Array<Record<string, unknown>>
  } | null>(null)

  const effectiveRecordType = (subCategory === 'CUSTOM' && customType.trim() ? customType.trim() : subCategory).toUpperCase()

  const inspectMut = useMutation({
    mutationFn: async (selected: File) => {
      const fd = new FormData()
      fd.append('file', selected)
      return api.upload<{ filename: string; total_rows: number; columns: SchemaCol[] }>('/ingestion/discover-file-schema', fd)
    },
    onSuccess: (res) => {
      setFileSchema(res)
      setValidationResult(null)
      setLastUpload(null)
      if (!datasetName.trim()) {
        setDatasetName(res.filename.replace(/\.(csv|xlsx)$/i, ''))
      }
      const colLowers = res.columns.map((c) => c.column.trim().toLowerCase())
      if (colLowers.some((c) => c === 'order_id' || c === 'orderid')) {
        setDomain('Sales and Commercial')
        setSubCategory('ORDER')
      } else if (colLowers.some((c) => c === 'employee_id' || c === 'employeeid')) {
        setDomain('Human Resources')
        setSubCategory('EMPLOYEE')
      }
      const preferredMeasure = ['net_order_value', 'recognized_revenue', 'gross_sales', 'gross_profit', 'amount'].find((m) =>
        colLowers.includes(m)
      )
      if (preferredMeasure) {
        const actualCol = res.columns.find((c) => c.column.trim().toLowerCase() === preferredMeasure)?.column
        if (actualCol) setPrimaryMeasure(actualCol)
      } else {
        setPrimaryMeasure('')
      }
      setRules(
        res.columns.map((c) => ({
          sourceCol: c.column,
          targetField: c.column.trim().toLowerCase().replace(/\s+/g, '_'),
          dataType: inferDefaultType(c.inferred_type, c.column),
          required: false,
          ignore: false,
        }))
      )
      toast.ok(`Detected ${res.columns.length} columns across ${res.total_rows} rows`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const aiAnalyzeMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a CSV or Excel (.xlsx) file first')
      const fd = new FormData()
      fd.append('file', file)
      return api.upload<AiAnalyzeResult>('/ingestion/ai-analyze', fd)
    },
    onSuccess: (res) => {
      setAiAnalysis(res)
      const mappedDomain =
        res.record_type === 'INVENTORY'
          ? 'Operations'
          : AI_DOMAIN_MAP[res.domain] || 'Other'
      setDomain(mappedDomain)
      const options = DOMAIN_CATEGORIES[mappedDomain] || DOMAIN_CATEGORIES.Other
      const rt = res.record_type.replace(/S$/, '')
      const matched =
        options.find((o) => o.recordType === res.record_type || o.recordType === rt) || options[0]
      if (matched) setSubCategory(matched.recordType)

      if (res.columns?.length) {
        const aiByCol = new Map(res.columns.map((c) => [c.source_col, c]))
        setRules((prev) =>
          prev.map((r) => {
            const c = aiByCol.get(r.sourceCol)
            if (!c) return r
            return {
              ...r,
              targetField: c.target_field || r.targetField,
              dataType: mapAiType(c.data_type),
              required: Boolean(c.required),
              ignore: false,
            }
          })
        )
      }
      setValidationResult(null)
      toast.ok(`AI standardized ${res.columns.length} columns (${res.engine === 'ai' ? 'LLM' : 'Smart Rules'})`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const buildMappingAndSchema = () => {
    const mapping: Record<string, string> = {}
    const schema: Record<string, { type: string; required: boolean }> = {}
    for (const r of rules) {
      if (r.ignore || !r.targetField.trim()) continue
      const target = r.targetField.trim()
      mapping[target] = r.sourceCol
      schema[target] = { type: r.dataType, required: r.required }
    }
    return { mapping, schema }
  }

  const validateMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a CSV or Excel (.xlsx) file first')
      const { mapping, schema } = buildMappingAndSchema()
      const fd = new FormData()
      fd.append('file', file)
      fd.append('default_record_type', effectiveRecordType)
      fd.append('dataset_domain', domain)
      if (primaryMeasure) fd.append('primary_measure', primaryMeasure)
      fd.append('mapping_json', JSON.stringify(mapping))
      fd.append('column_schema_json', JSON.stringify(schema))
      return api.upload<any>('/ingestion/validate-file', fd)
    },
    onSuccess: (res) => {
      setValidationResult(res)
      if (res.error_rows > 0) {
        toast.err(`Validation found ${res.error_rows} error(s) out of ${res.total_rows} rows`)
      } else {
        toast.ok(`Validated ${res.valid_rows} ready rows (${res.duplicate_rows} duplicates)`)
      }
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a CSV or Excel (.xlsx) file')
      const { mapping, schema } = buildMappingAndSchema()
      const fd = new FormData()
      fd.append('file', file)
      fd.append('default_record_type', effectiveRecordType)
      fd.append('dataset_domain', domain)
      if (primaryMeasure) fd.append('primary_measure', primaryMeasure)
      if (datasetName.trim()) fd.append('dataset_name', datasetName.trim())
      if (datasetDesc.trim()) fd.append('dataset_description', datasetDesc.trim())
      fd.append('mapping_json', JSON.stringify(mapping))
      fd.append('column_schema_json', JSON.stringify(schema))
      return api.upload<{
        status: string
        valid_rows: number
        duplicate_rows: number
        error_rows: number
        dataset_id?: string
        record_type?: string
        semantic_mapping_complete?: boolean
        missing_mappings?: string[]
        stages?: Record<string, boolean>
        error_summary?: Array<{ row: number; error: string }>
      }>('/ingestion/upload', fd)
    },
    onSuccess: (res) => {
      if (res.status === 'FAILED' || (res.valid_rows === 0 && res.error_rows > 0)) {
        const firstErr = res.error_summary?.[0]?.error || 'No valid rows could be parsed'
        toast.err(`Import failed (${res.error_rows} errors): ${firstErr}`)
      } else {
        if (res.semantic_mapping_complete === false) {
          toast.err(`Persisted ${res.valid_rows} ${res.record_type || ''} rows, but semantic mapping is incomplete: ${(res.missing_mappings || []).join(', ')}`)
        } else {
          toast.ok(`Ingested ${res.valid_rows} ${res.record_type || ''} records (${res.duplicate_rows} duplicates, ${res.error_rows} errors)`)
        }
        setLastUpload(res)
        setFile(null)
        setFileSchema(null)
        setRules([])
        setAiAnalysis(null)
        setValidationResult(null)
      }
      invalidateDatasetDependentQueries(qc)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const domainOptions = DOMAIN_CATEGORIES[domain] || DOMAIN_CATEGORIES.Other

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ArrowUpTrayIcon className="size-4 text-[#0095D4]" />
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Universal Schema-Driven CSV / Excel Import</h2>
        </div>
        <span className="text-[11px] text-[#718096]">Max 10 MB · Any Domain</span>
      </div>

      {/* Step 1-4: Classification, File & Dataset Metadata */}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-0.5 text-[11px]">
          <span className="text-[#718096]">Dataset Domain</span>
          <select
            value={domain}
            onChange={(e) => {
              const nextDomain = e.target.value
              setDomain(nextDomain)
              const first = (DOMAIN_CATEGORIES[nextDomain] || DOMAIN_CATEGORIES.Other)[0]
              if (first) setSubCategory(first.recordType)
            }}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1.5 text-xs outline-none"
          >
            {Object.keys(DOMAIN_CATEGORIES).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="space-y-0.5 text-[11px]">
          <span className="text-[#718096]">Dataset Classification</span>
          <select
            value={subCategory}
            onChange={(e) => setSubCategory(e.target.value)}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1.5 text-xs outline-none"
          >
            {domainOptions.map((opt) => (
              <option key={opt.label} value={opt.recordType}>{opt.label}</option>
            ))}
          </select>
        </label>
      </div>

      {subCategory === 'CUSTOM' && (
        <input
          value={customType}
          onChange={(e) => setCustomType(e.target.value)}
          placeholder="Custom classification key (e.g. TELEMETRY, LOGISTICS)"
          className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-1.5 text-xs outline-none"
        />
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={datasetName}
          onChange={(e) => setDatasetName(e.target.value)}
          placeholder="Dataset Name (auto-registers in BI & AI)"
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-1.5 text-xs outline-none"
        />
        <input
          value={datasetDesc}
          onChange={(e) => setDatasetDesc(e.target.value)}
          placeholder="Description (optional)"
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-1.5 text-xs outline-none"
        />
      </div>

      <input
        type="file"
        accept=".csv,.xlsx"
        onChange={(e) => {
          const picked = e.target.files?.[0] ?? null
          setFile(picked)
          setFileSchema(null)
          setRules([])
          setAiAnalysis(null)
          setValidationResult(null)
          if (picked) inspectMut.mutate(picked)
        }}
        className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs"
      />

      {/* Step 5-7: Dynamic Column Mapping & Data Type Configuration */}
      {fileSchema && rules.length > 0 && (
        <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold">Column Mapping &amp; Schema: {fileSchema.filename}</span>
            <div className="flex items-center gap-2">
              <span className="text-[#718096]">{fileSchema.total_rows} rows · {domain}</span>
              <button
                type="button"
                disabled={aiAnalyzeMut.isPending}
                onClick={() => aiAnalyzeMut.mutate()}
                className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-[#0095D4] to-[#00BFFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <SparklesIcon className="size-3.5" />
                {aiAnalyzeMut.isPending ? 'Analyzing...' : 'AI Clean & Standardize'}
              </button>
            </div>
          </div>
          {aiAnalysis && (
            <div className="rounded border border-[#0095D4]/30 bg-[#0095D4]/5 p-2 text-[11px] space-y-1">
              <div className="flex items-center justify-between font-medium text-[#172033] dark:text-white">
                <span>AI Data Quality &amp; Schema Summary</span>
                <span className="text-[10px] uppercase tracking-wide text-[#0095D4]">
                  {aiAnalysis.engine === 'ai' ? 'AI Verified' : 'Smart Rules'}
                </span>
              </div>
              <p className="text-[#4A5568] dark:text-slate-300">{aiAnalysis.summary}</p>
              {aiAnalysis.issues.length > 0 && (
                <ul className="list-disc pl-4 text-amber-700 dark:text-amber-300 space-y-0.5">
                  {aiAnalysis.issues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {fileSchema && rules.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] pb-1">
              <span className="text-[#718096]">Primary Financial Measure (optional):</span>
              <select
                value={primaryMeasure}
                onChange={(e) => setPrimaryMeasure(e.target.value)}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px] outline-none"
              >
                <option value="">None (preserve all measures independently)</option>
                {rules
                  .filter((r) => ['currency', 'decimal', 'integer', 'float', 'percentage'].includes(r.dataType))
                  .map((r) => (
                    <option key={r.sourceCol} value={r.sourceCol}>
                      {r.sourceCol}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {rules.map((r, idx) => (
              <div key={r.sourceCol} className="grid grid-cols-[1fr_1fr_96px_auto] gap-1.5 items-center text-[11px]">
                <span className="font-mono truncate text-[#172033] dark:text-white" title={r.sourceCol}>
                  {r.sourceCol}
                </span>
                <input
                  value={r.targetField}
                  disabled={r.ignore}
                  onChange={(e) =>
                    setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, targetField: e.target.value } : x)))
                  }
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px] outline-none disabled:opacity-40"
                />
                <select
                  value={r.dataType}
                  disabled={r.ignore}
                  onChange={(e) =>
                    setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, dataType: e.target.value } : x)))
                  }
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-1.5 py-1 text-[11px] outline-none disabled:opacity-40"
                >
                  {DATA_TYPES.map((dt) => (
                    <option key={dt} value={dt}>{dt}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1 text-[10px] text-[#718096] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={r.ignore}
                    onChange={(e) =>
                      setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, ignore: e.target.checked } : x)))
                    }
                  />
                  Skip
                </label>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 8-9: Validation & Preview Results */}
      {validationResult && (
        <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-3 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Validation Summary</span>
            <div className="flex items-center gap-2">
              <StatusIndicator status="success" label={`${validationResult.valid_rows} Valid`} />
              <StatusIndicator status="neutral" label={`${validationResult.duplicate_rows} Dup`} />
              {validationResult.error_rows > 0 && (
                <StatusIndicator status="failure" label={`${validationResult.error_rows} Errors`} />
              )}
            </div>
          </div>
          {validationResult.errors.length > 0 && (
            <div className="text-rose-600 space-y-0.5 max-h-24 overflow-y-auto">
              {validationResult.errors.slice(0, 5).map((err) => (
                <div key={err.row}>Row {err.row}: {err.error}</div>
              ))}
            </div>
          )}
          {validationResult.sample_mapped.length > 0 && (
            <DataTable
              columns={Object.keys(validationResult.sample_mapped[0]).slice(0, 4).map((k) => ({ key: k, label: k }))}
              rows={validationResult.sample_mapped.slice(0, 3).map((row) => {
                const out: Record<string, string> = {}
                for (const k of Object.keys(validationResult.sample_mapped[0]).slice(0, 4)) {
                  out[k] = String(row[k] ?? '')
                }
                return out
              })}
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!file || validateMut.isPending}
          onClick={() => validateMut.mutate()}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-2 text-xs font-semibold hover:bg-[#F7F9FC] dark:hover:bg-white/5 disabled:opacity-50"
        >
          <CheckBadgeIcon className="size-4 text-[#0095D4]" />
          {validateMut.isPending ? 'Validating...' : 'Validate & Preview'}
        </button>
        <button
          type="button"
          disabled={!file || uploadMut.isPending}
          onClick={() => uploadMut.mutate()}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
        >
          <PlayIcon className="size-3.5" />
          {uploadMut.isPending ? 'Ingesting...' : 'Run Ingestion'}
        </button>
      </div>
      {lastUpload && (
        <div
          className={`rounded-md border px-3 py-2.5 text-xs space-y-2 ${
            lastUpload.semantic_mapping_complete === false
              ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10'
              : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold">
                {lastUpload.semantic_mapping_complete === false
                  ? 'Ingestion persisted with incomplete financial mapping'
                  : 'Ingestion, semantic mapping & profiling complete'}
              </span>
              {lastUpload.record_type && (
                <span className="ml-2 rounded bg-white/80 dark:bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
                  {lastUpload.record_type}
                </span>
              )}
            </div>
            {lastUpload.dataset_id && (
              <button
                type="button"
                onClick={() => navigate(`/analytics-suite/data/datasets/${lastUpload.dataset_id}/analyze`)}
                className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 text-[11px] font-semibold"
              >
                Open Analytical Workspace →
              </button>
            )}
          </div>
          {lastUpload.missing_mappings && lastUpload.missing_mappings.length > 0 && (
            <div className="text-[11px] text-amber-800 dark:text-amber-200">
              Missing: {lastUpload.missing_mappings.join(', ')}
            </div>
          )}
          {lastUpload.stages && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {Object.entries(lastUpload.stages).map(([k, ok]) => (
                <span
                  key={k}
                  className={`rounded px-1.5 py-0.5 font-medium ${
                    ok ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-600/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {ok ? '✓' : '!'} {k.replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
