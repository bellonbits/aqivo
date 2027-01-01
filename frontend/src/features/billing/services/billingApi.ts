import { api } from '@/lib/api'
import type { BillingEntitlementItem, BillingInvoiceItem, BillingPlanItem } from '../types'

export const billingApi = {
  getOverview: () => api.get<any>('/billing/overview'),
  getSubscription: () => api.get<any>('/billing/subscription'),
  listPlans: () => api.get<{ items: BillingPlanItem[] }>('/billing/plans'),
  upgradePlan: (planTier: string) => api.post<any>('/billing/subscription/upgrade', { plan_tier: planTier }),
  downgradePlan: (planTier: string) => api.post<any>('/billing/subscription/downgrade', { plan_tier: planTier }),
  cancelSubscription: (reason?: string) =>
    api.post<any>('/billing/subscription/cancel', { reason: reason || 'User requested cancellation' }),
  reactivateSubscription: () => api.post<any>('/billing/subscription/reactivate', {}),
  getUsage: () => api.get<{ usage: Record<string, any>; daily_series: any[] }>('/billing/usage'),
  getUsageBreakdown: () =>
    api.get<{ provider_breakdown: any[]; module_breakdown: any[] }>('/billing/usage/breakdown'),
  getEntitlements: () => api.get<{ items: BillingEntitlementItem[] }>('/billing/entitlements'),
  listInvoices: () => api.get<{ items: BillingInvoiceItem[] }>('/billing/invoices'),
  getInvoiceDetail: (id: string) => api.get<any>(`/billing/invoices/${id}`),
  listPaymentMethods: () => api.get<{ items: any[] }>('/billing/payment-methods'),
  setupPaymentMethod: (payload: { provider: string; label?: string }) =>
    api.post<any>('/billing/payment-methods/setup', payload),
  updateSettings: (payload: { monthly_spend_cap?: number; auto_renew?: boolean }) =>
    api.patch<any>('/billing/settings', payload),
  getHistory: () => api.get<{ items: any[] }>('/billing/history'),
  getReadiness: () => api.get<any>('/enterprise/readiness'),
}
