import type { QueryClient } from '@tanstack/react-query'

const SYNC_QUERY_KEYS: ReadonlyArray<readonly string[]> = [
  ['exec-overview'],
  ['analytics-bi-exec-overview'],
  ['bi-datasets'],
  ['analytics-bi-datasets'],
  ['analytics-bi-dataset-preview'],
  ['dataset-intelligence'],
  ['dataset-statistics'],
  ['commercial-sales'],
  ['commercial-expenses'],
  ['fin-statements'],
  ['fin-sales'],
  ['fin-expenses'],
  ['fin-transactions'],
  ['ai-datasets'],
  ['ingestion-jobs'],
  ['ingestion-records'],
  ['data-jobs'],
  ['sync-status'],
  ['field-registry'],
]

export function invalidateDatasetDependentQueries(qc: QueryClient): void {
  for (const key of SYNC_QUERY_KEYS) {
    void qc.invalidateQueries({ queryKey: [...key] })
  }
}
