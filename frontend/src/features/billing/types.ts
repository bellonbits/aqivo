export type BillingTab =
  | 'overview'
  | 'plans'
  | 'plan-detail'
  | 'subscription'
  | 'sub-change'
  | 'sub-cancel'
  | 'sub-history'
  | 'usage'
  | 'usage-analytics'
  | 'usage-ai'
  | 'usage-api'
  | 'usage-data'
  | 'usage-storage'
  | 'usage-seats'
  | 'limits'
  | 'quotas'
  | 'invoices'
  | 'invoice-detail'
  | 'payments'
  | 'payment-methods'
  | 'billing-profile'
  | 'tax'
  | 'notifications'
  | 'settings'

export interface BillingPlanItem {
  plan_tier: string
  currency: string
  monthly_price: number
  ai_actions_limit: number
  workflow_runs_limit?: number
  cases_limit?: number
  invoices_limit?: number
  workflows_limit?: number
  integrations_limit?: number
  monthly_spend_cap?: number
}

export interface BillingEntitlementItem {
  label: string
  used: number
  limit: number
  pct: number
  status: 'OK' | 'APPROACHING' | 'REACHED' | string
}

export interface BillingInvoiceItem {
  id: string
  invoice_number: string
  billing_period: string
  issue_date?: string | null
  due_date?: string | null
  amount: number
  currency: string
  status: string
  description?: string | null
}
