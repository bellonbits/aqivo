import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { MagnifyingGlassIcon, TableCellsIcon } from '@heroicons/react/24/outline'
import { dataApi } from '@/features/data/services/dataApi'
import { DataTable, StatusIndicator } from '@/components/analytics/AnalyticsUI'

export function DatasetFieldExplorer() {
  const navigate = useNavigate()
  const [datasetId, setDatasetId] = useState<string>('')
  const [search, setSearch] = useState<string>('')
  const [roleFilter, setRoleFilter] = useState<string>('')
  const [typeFilter, setTypeFilter] = useState<string>('')

  const dsQ = useQuery({
    queryKey: ['bi-datasets', 'field-explorer'],
    queryFn: () => dataApi.listDatasets(),
  })

  const fieldsQ = useQuery({
    queryKey: ['field-registry', datasetId, search, roleFilter, typeFilter],
    queryFn: () =>
      dataApi.listFields({
        ...(datasetId ? { dataset_id: datasetId } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(typeFilter ? { data_type: typeFilter } : {}),
      }),
  })

  const datasets = dsQ.data?.items ?? []
  const fields = fieldsQ.data?.items ?? []
  const diagnostics = fieldsQ.data?.diagnostics ?? []

  if (datasets.length === 0 && fields.length === 0) return null

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <TableCellsIcon className="size-4 text-[#0095D4]" />
            Central Dataset Field Explorer &amp; Schema Registry ({fields.length} fields)
          </h2>
          <p className="text-[11px] text-[#718096]">
            Every ingested source column, inferred type, semantic classification, and allowed analytical operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <MagnifyingGlassIcon className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fields..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 pl-7 pr-2.5 py-1 text-xs outline-none w-40"
            />
          </div>
          <select
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1 text-xs outline-none"
          >
            <option value="">All Datasets ({datasets.length})</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.column_count} cols)
              </option>
            ))}
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1 text-xs outline-none"
          >
            <option value="">All Roles</option>
            <option value="dimension">Dimensions</option>
            <option value="measure">Measures</option>
            <option value="date">Dates</option>
            <option value="identifier">Identifiers</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1 text-xs outline-none"
          >
            <option value="">All Types</option>
            {['string', 'integer', 'decimal', 'currency', 'percentage', 'date', 'datetime', 'boolean', 'identifier', 'categorical', 'email', 'url'].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Field Visibility Diagnostics */}
      {diagnostics.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          {diagnostics.map((diag: any) => (
            <div
              key={diag.dataset_id}
              className="inline-flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1"
            >
              <span className="font-medium text-[#172033] dark:text-white">{diag.dataset_name}:</span>
              <span className="font-mono text-[#718096]">
                Source {diag.source_columns} → Parsed {diag.parsed_columns} → Stored {diag.stored_columns} → Registry {diag.registry_columns} → API {diag.api_columns}
              </span>
              <StatusIndicator status={diag.status === 'SYNCED' ? 'success' : 'warning'} label={diag.status} />
              <button
                type="button"
                onClick={() => navigate(`/analytics-suite/data/datasets/${diag.dataset_id}/analyze`)}
                className="text-[#0095D4] hover:underline font-medium"
              >
                Analyze →
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto max-h-80 overflow-y-auto">
        <DataTable
          columns={[
            { key: 'dataset', label: 'Dataset' },
            { key: 'name', label: 'Source Column' },
            { key: 'display', label: 'Display Label' },
            { key: 'dtype', label: 'Type' },
            { key: 'role', label: 'Role' },
            { key: 'semantic', label: 'Semantic Type' },
            { key: 'unit', label: 'Unit / Currency' },
            { key: 'distinct', label: 'Distinct', align: 'right' },
            { key: 'samples', label: 'Sample Values' },
          ]}
          rows={fields.map((f: any) => ({
            dataset: <span className="text-[11px] text-[#718096] whitespace-nowrap">{f.dataset_name}</span>,
            name: <span className="font-mono text-xs font-semibold whitespace-nowrap">{f.original_name || f.name}</span>,
            display: <span className="text-xs whitespace-nowrap">{f.display_name}</span>,
            dtype: (
              <span className="rounded bg-[#F7F9FC] dark:bg-white/5 border border-[#E7ECF2] dark:border-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                {f.data_type}
              </span>
            ),
            role: <span className="text-[11px] capitalize">{f.role}</span>,
            semantic: <span className="text-[11px] text-[#718096] whitespace-nowrap">{String(f.semantic_type || '').replace(/_/g, ' ')}</span>,
            unit: <span className="font-mono text-[11px]">{f.currency || f.unit || '—'}</span>,
            distinct: <span className="font-mono text-[11px]">{f.distinct_count ?? '—'}</span>,
            samples: (
              <span className="text-[11px] text-[#718096] truncate max-w-[180px] inline-block" title={(f.sample_values || []).join(', ')}>
                {(f.sample_values || []).slice(0, 3).join(', ') || '—'}
              </span>
            ),
          }))}
          emptyTitle="No matching fields in registry"
        />
      </div>
    </div>
  )
}
