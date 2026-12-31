export const AQIVO_COLORS = {
  primary: '#00BFFF',
  secondary: '#02CCFE',
  accent: '#0095D4',
  darkNavy: '#0B1220',
  sidebarDark: '#101A2B',
  lightBackground: '#F7F9FC',
  surface: '#FFFFFF',
  primaryText: '#172033',
  secondaryText: '#718096',
  border: '#E7ECF2',
  success: '#16A36A',
  warning: '#D99A28',
  error: '#DC5252',
} as const

export const AQIVO_TYPOGRAPHY = {
  fontFamily: "'Inter', 'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  display: 'text-2xl font-semibold tracking-tight',
  pageHeading: 'text-[22px] leading-7 font-semibold tracking-tight text-[#172033] dark:text-white',
  sectionHeading: 'text-[15px] leading-6 font-semibold text-[#172033] dark:text-white',
  body: 'text-[13px] leading-5 text-[#172033] dark:text-slate-200',
  secondary: 'text-xs text-[#718096] dark:text-slate-400',
  label: 'text-[11px] font-medium text-[#718096] dark:text-slate-400',
  numeric: 'text-2xl font-semibold tracking-tight tabular-nums text-[#172033] dark:text-white',
  table: 'text-xs tabular-nums',
} as const

export const AQIVO_SURFACE = {
  card: 'rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B]',
  panel: 'rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220]',
} as const
