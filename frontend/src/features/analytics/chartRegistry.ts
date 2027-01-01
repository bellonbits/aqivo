export type ChartGroup =
  | 'Comparison'
  | 'Trend'
  | 'Part of Whole'
  | 'Distribution'
  | 'Relationship'
  | 'Single Value'
  | 'Process & Change'
  | 'Tabular'
  | 'Geographic'

export type ChartTypeId =
  | 'COLUMN'
  | 'BAR'
  | 'GROUPED_BAR'
  | 'STACKED_BAR'
  | 'STACKED_100_BAR'
  | 'LINE'
  | 'MULTI_LINE'
  | 'AREA'
  | 'STACKED_AREA'
  | 'COMBO'
  | 'PIE'
  | 'DONUT'
  | 'TREEMAP'
  | 'HISTOGRAM'
  | 'BOX_PLOT'
  | 'SCATTER'
  | 'BUBBLE'
  | 'HEATMAP'
  | 'KPI'
  | 'GAUGE'
  | 'BULLET'
  | 'FUNNEL'
  | 'WATERFALL'
  | 'TABLE'
  | 'PIVOT'
  | 'KENYA_MAP'

export type NumberFormatMode = 'AUTO' | 'KES' | 'PCT' | 'COMPACT' | 'RAW'

export interface FieldSelectionContext {
  dimCount: number
  measureCount: number
  hasDateDim: boolean
  hasGeoDim: boolean
}

export interface ChartDefinition {
  id: ChartTypeId
  name: string
  group: ChartGroup
  phase: 1 | 2 | 3
  description: string
  minDims: number
  maxDims: number
  minMeasures: number
  maxMeasures: number
  requiresDate?: boolean
  requiresGeo?: boolean
  checkEligibility: (ctx: FieldSelectionContext) => { eligible: boolean; reason?: string }
}

export const CHART_GROUPS: ChartGroup[] = [
  'Comparison',
  'Trend',
  'Single Value',
  'Tabular',
  'Part of Whole',
  'Distribution',
  'Relationship',
  'Process & Change',
  'Geographic',
]

export const CHART_PALETTES: Record<string, string[]> = {
  'Aqivo Cyan': ['#0095D4', '#00BFFF', '#0E9F6E', '#F59E0B', '#6366F1', '#EC4899'],
  'Oceanic Slate': ['#172033', '#0095D4', '#38BDF8', '#64748B', '#0F766E', '#94A3B8'],
  'Emerald & Gold': ['#059669', '#10B981', '#F59E0B', '#0284C7', '#8B5CF6', '#EF4444'],
  'High Contrast': ['#2563EB', '#DC2626', '#16A34A', '#D97706', '#9333EA', '#0891B2'],
}

export const CHART_REGISTRY: ChartDefinition[] = [
  // Phase 1: Comparison
  {
    id: 'COLUMN',
    name: 'Column',
    group: 'Comparison',
    phase: 1,
    description: 'Vertical bars comparing categories',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Column needs at least 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Column needs at least 1 measure' }
          : { eligible: true },
  },
  {
    id: 'BAR',
    name: 'Bar (Horizontal)',
    group: 'Comparison',
    phase: 1,
    description: 'Horizontal bars ideal for ranked labels',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Bar needs at least 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Bar needs at least 1 measure' }
          : { eligible: true },
  },
  {
    id: 'GROUPED_BAR',
    name: 'Grouped Column',
    group: 'Comparison',
    phase: 1,
    description: 'Side-by-side series comparison',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Grouped needs at least 1 dimension' }
        : dimCount < 2 && measureCount < 2
          ? { eligible: false, reason: 'Grouped needs 2 dimensions or 2+ measures' }
          : { eligible: true },
  },
  {
    id: 'STACKED_BAR',
    name: 'Stacked Column',
    group: 'Comparison',
    phase: 1,
    description: 'Stacked totals by series or multiple measures',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Stacked needs at least 1 dimension' }
        : dimCount < 2 && measureCount < 2
          ? { eligible: false, reason: 'Stacked needs 2 dimensions or 2+ measures' }
          : { eligible: true },
  },
  {
    id: 'STACKED_100_BAR',
    name: '100% Stacked',
    group: 'Comparison',
    phase: 1,
    description: 'Proportional share summing to 100%',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: '100% Stacked needs at least 1 dimension' }
        : dimCount < 2 && measureCount < 2
          ? { eligible: false, reason: '100% Stacked needs 2 dimensions or 2+ measures' }
          : { eligible: true },
  },

  // Phase 1: Trend
  {
    id: 'LINE',
    name: 'Line',
    group: 'Trend',
    phase: 1,
    description: 'Continuous trend over ordered axis',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Line needs 1 dimension (ideally a date)' }
        : measureCount < 1
          ? { eligible: false, reason: 'Line needs at least 1 measure' }
          : { eligible: true },
  },
  {
    id: 'MULTI_LINE',
    name: 'Multi-Line',
    group: 'Trend',
    phase: 1,
    description: 'Compare multiple series over time',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Multi-line needs at least 1 dimension' }
        : dimCount < 2 && measureCount < 2
          ? { eligible: false, reason: 'Multi-line needs 2 dimensions or 2+ measures' }
          : { eligible: true },
  },
  {
    id: 'AREA',
    name: 'Area',
    group: 'Trend',
    phase: 1,
    description: 'Filled trend showing cumulative volume',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Area needs at least 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Area needs at least 1 measure' }
          : { eligible: true },
  },
  {
    id: 'STACKED_AREA',
    name: 'Stacked Area',
    group: 'Trend',
    phase: 1,
    description: 'Stacked volume trends over time',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Stacked Area needs at least 1 dimension' }
        : dimCount < 2 && measureCount < 2
          ? { eligible: false, reason: 'Stacked Area needs 2 dimensions or 2+ measures' }
          : { eligible: true },
  },
  {
    id: 'COMBO',
    name: 'Combo (Bar + Line)',
    group: 'Trend',
    phase: 1,
    description: 'Dual-axis bar + line for two measures',
    minDims: 1,
    maxDims: 1,
    minMeasures: 2,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Combo needs 1 dimension' }
        : measureCount < 2
          ? { eligible: false, reason: 'Combo needs 2 measures (Bar + Line)' }
          : { eligible: true },
  },

  // Phase 1: Single Value & Tabular
  {
    id: 'KPI',
    name: 'KPI Card',
    group: 'Single Value',
    phase: 1,
    description: 'Headline metric with period delta',
    minDims: 0,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 2,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'KPI needs 1 measure' } : { eligible: true },
  },
  {
    id: 'TABLE',
    name: 'Table',
    group: 'Tabular',
    phase: 1,
    description: 'Sortable multi-column summary table',
    minDims: 0,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 6,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'Table needs at least 1 measure' } : { eligible: true },
  },

  // Part of Whole
  {
    id: 'PIE',
    name: 'Pie',
    group: 'Part of Whole',
    phase: 2,
    description: 'Share of total across categories',
    minDims: 1,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Pie needs 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Pie needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'DONUT',
    name: 'Donut',
    group: 'Part of Whole',
    phase: 2,
    description: 'Ring share chart with center total',
    minDims: 1,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Donut needs 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Donut needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'TREEMAP',
    name: 'Treemap',
    group: 'Part of Whole',
    phase: 2,
    description: 'Proportional area blocks',
    minDims: 1,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Treemap needs at least 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Treemap needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'HISTOGRAM',
    name: 'Histogram',
    group: 'Distribution',
    phase: 2,
    description: 'Value frequency distribution bins',
    minDims: 0,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'Histogram needs 1 numeric measure' } : { eligible: true },
  },
  {
    id: 'BOX_PLOT',
    name: 'Box Plot',
    group: 'Distribution',
    phase: 2,
    description: 'Min, Q1, median, Q3, max & outliers',
    minDims: 0,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'Box Plot needs 1 numeric measure' } : { eligible: true },
  },
  {
    id: 'SCATTER',
    name: 'Scatter',
    group: 'Relationship',
    phase: 2,
    description: 'Correlation between 2 measures',
    minDims: 0,
    maxDims: 1,
    minMeasures: 2,
    maxMeasures: 2,
    checkEligibility: ({ measureCount }) =>
      measureCount < 2 ? { eligible: false, reason: 'Scatter needs 2 measures' } : { eligible: true },
  },
  {
    id: 'BUBBLE',
    name: 'Bubble',
    group: 'Relationship',
    phase: 2,
    description: '3-measure correlation with bubble size',
    minDims: 0,
    maxDims: 1,
    minMeasures: 3,
    maxMeasures: 3,
    checkEligibility: ({ measureCount }) =>
      measureCount < 3 ? { eligible: false, reason: 'Bubble needs 3 measures' } : { eligible: true },
  },
  {
    id: 'HEATMAP',
    name: 'Heatmap',
    group: 'Relationship',
    phase: 2,
    description: '2-dimension matrix intensity',
    minDims: 2,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 2
        ? { eligible: false, reason: 'Heatmap needs 2 dimensions' }
        : measureCount < 1
          ? { eligible: false, reason: 'Heatmap needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'PIVOT',
    name: 'Pivot Table',
    group: 'Tabular',
    phase: 2,
    description: 'Cross-tab with subtotals & grand total',
    minDims: 2,
    maxDims: 2,
    minMeasures: 1,
    maxMeasures: 4,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 2
        ? { eligible: false, reason: 'Pivot needs 2 dimensions' }
        : measureCount < 1
          ? { eligible: false, reason: 'Pivot needs at least 1 measure' }
          : { eligible: true },
  },

  // Single Value & Process & Geographic
  {
    id: 'GAUGE',
    name: 'Gauge',
    group: 'Single Value',
    phase: 3,
    description: 'Progress against saved target',
    minDims: 0,
    maxDims: 0,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'Gauge needs 1 measure' } : { eligible: true },
  },
  {
    id: 'BULLET',
    name: 'Bullet',
    group: 'Single Value',
    phase: 3,
    description: 'Actual vs target & qualitative bands',
    minDims: 0,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ measureCount }) =>
      measureCount < 1 ? { eligible: false, reason: 'Bullet needs 1 measure' } : { eligible: true },
  },
  {
    id: 'FUNNEL',
    name: 'Funnel',
    group: 'Process & Change',
    phase: 3,
    description: 'Ordered stage conversion drop-off',
    minDims: 1,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Funnel needs 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Funnel needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'WATERFALL',
    name: 'Waterfall',
    group: 'Process & Change',
    phase: 3,
    description: 'Positive/negative bridge to total',
    minDims: 1,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    checkEligibility: ({ dimCount, measureCount }) =>
      dimCount < 1
        ? { eligible: false, reason: 'Waterfall needs 1 dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Waterfall needs 1 measure' }
          : { eligible: true },
  },
  {
    id: 'KENYA_MAP',
    name: 'Kenya Bubble Map',
    group: 'Geographic',
    phase: 3,
    description: 'Regional bubbles across Kenya',
    minDims: 1,
    maxDims: 1,
    minMeasures: 1,
    maxMeasures: 1,
    requiresGeo: true,
    checkEligibility: ({ hasGeoDim, measureCount }) =>
      !hasGeoDim
        ? { eligible: false, reason: 'Map needs a region/county dimension' }
        : measureCount < 1
          ? { eligible: false, reason: 'Map needs 1 measure' }
          : { eligible: true },
  },
]

export const KENYA_REGION_COORDS: Record<string, { lat: number; lng: number; label: string }> = {
  nairobi: { lat: -1.2864, lng: 36.8172, label: 'Nairobi' },
  mombasa: { lat: -4.0435, lng: 39.6682, label: 'Mombasa' },
  kisumu: { lat: -0.0917, lng: 34.768, label: 'Kisumu' },
  nakuru: { lat: -0.3031, lng: 36.08, label: 'Nakuru' },
  eldoret: { lat: 0.5143, lng: 35.2698, label: 'Eldoret' },
  nyeri: { lat: -0.4197, lng: 36.9553, label: 'Nyeri' },
  thika: { lat: -1.0332, lng: 37.0693, label: 'Thika' },
  kiambu: { lat: -1.1714, lng: 36.8356, label: 'Kiambu' },
  machakos: { lat: -1.5177, lng: 37.2634, label: 'Machakos' },
  meru: { lat: 0.0463, lng: 37.6559, label: 'Meru' },
  kakamega: { lat: 0.2827, lng: 34.7519, label: 'Kakamega' },
  kisii: { lat: -0.6817, lng: 34.7667, label: 'Kisii' },
  naivasha: { lat: -0.7172, lng: 36.431, label: 'Naivasha' },
  malindi: { lat: -3.2192, lng: 40.1169, label: 'Malindi' },
  kitale: { lat: 1.0157, lng: 35.0062, label: 'Kitale' },
  nanyuki: { lat: 0.0167, lng: 37.0667, label: 'Nanyuki' },
  kericho: { lat: -0.3677, lng: 35.2831, label: 'Kericho' },
  embu: { lat: -0.5311, lng: 37.4506, label: 'Embu' },
  kilifi: { lat: -3.6305, lng: 39.8499, label: 'Kilifi' },
  bungoma: { lat: 0.5635, lng: 34.5606, label: 'Bungoma' },
  garissa: { lat: -0.4532, lng: 39.646, label: 'Garissa' },
  narok: { lat: -1.0875, lng: 35.8771, label: 'Narok' },
  voi: { lat: -3.3961, lng: 38.5561, label: 'Voi' },
  lamu: { lat: -2.2717, lng: 40.902, label: 'Lamu' },
  isiolo: { lat: 0.3556, lng: 37.5833, label: 'Isiolo' },
}

export function suggestDefaultChart(ctx: FieldSelectionContext): ChartTypeId {
  if (ctx.dimCount === 0 && ctx.measureCount >= 1) return 'KPI'
  if (ctx.hasDateDim && ctx.measureCount >= 1) {
    return ctx.dimCount >= 2 || ctx.measureCount >= 2 ? 'MULTI_LINE' : 'LINE'
  }
  if (ctx.dimCount >= 2 && ctx.measureCount >= 1) return 'GROUPED_BAR'
  return 'COLUMN'
}

export function formatChartValue(val: number, fmt: NumberFormatMode, currency = 'KES'): string {
  if (Number.isNaN(val)) return '—'
  if (fmt === 'PCT') return `${val.toFixed(1)}%`
  if (fmt === 'RAW') return val.toLocaleString()
  if (fmt === 'COMPACT') {
    if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
    if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`
    return val.toLocaleString()
  }
  if (fmt === 'KES') {
    return `${currency === 'KES' ? 'KSh' : currency} ${val.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  }
  // AUTO
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (Math.abs(val) >= 1_000) return val.toLocaleString(undefined, { maximumFractionDigits: 0 })
  return val.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
