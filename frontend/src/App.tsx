import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { AuthProvider } from '@/features/auth/AuthContext'
import { ThemeProvider } from '@/context/ThemeContext'
import { ToastProvider } from '@/hooks/useToast'
import { ForgotPage, LoginPage, RegisterPage, ResetPage, VerifyEmailPage, VerifyPhonePage } from '@/features/auth/AuthPages'
import { PageLoading } from '@/components/ui'
import Landing from '@/pages/Landing'
import { PublicLayout } from '@/layouts/PublicLayout'
import { RouteSeoManager } from '@/components/common/RouteSeoManager'

const Templates = lazy(() => import('@/pages/Templates'))
const StoreLanding = lazy(() => import('@/pages/StoreLanding'))
const Solutions = lazy(() => import('@/pages/Solutions'))
const ServicesPage = lazy(() => import('@/pages/Services'))
const ProductsPage = lazy(() => import('@/pages/Products'))
const ProductDetailPage = lazy(() => import('@/pages/ProductDetail'))
const ProductAuthPage = lazy(() => import('@/pages/ProductAuth'))
const StoreAuthPage = lazy(() => import('@/pages/auth-products/StoreAuthPage'))
const UnitflowAuthPage = lazy(() => import('@/pages/auth-products/UnitflowAuthPage'))
const AnalyticsAuthPage = lazy(() => import('@/pages/auth-products/AnalyticsAuthPage'))
const FlowPilotAuthPage = lazy(() => import('@/pages/auth-products/FlowPilotAuthPage'))
const VoiceAuthPage = lazy(() => import('@/pages/auth-products/VoiceAuthPage'))
const FreeToolsPage = lazy(() => import('@/pages/FreeTools'))
const IndustriesPage = lazy(() => import('@/pages/Industries'))
const InsightsPage = lazy(() => import('@/pages/Insights'))
const AboutPage = lazy(() => import('@/pages/About'))
const ContactPage = lazy(() => import('@/pages/Contact'))
const EthicalArchitecture = lazy(() => import('@/pages/EthicalArchitecture'))
const ConfidentialitySecurity = lazy(() => import('@/pages/ConfidentialitySecurity'))
const Onboarding = lazy(() => import('@/features/onboarding/Onboarding'))
const DashboardLayout = lazy(() => import('@/layouts/DashboardLayout'))
const AnalyticsLayout = lazy(() => import('@/layouts/AnalyticsLayout'))
const AdminLayout = lazy(() => import('@/layouts/AdminLayout'))
const page = (loader: () => Promise<{ default: React.ComponentType }>) => lazy(loader)
const Home = page(() => import('@/pages/dashboard/Home'))
const MyBusiness = page(() => import('@/pages/dashboard/MyBusiness'))
const WebsitePage = page(() => import('@/pages/dashboard/Editor'))
const Services = page(() => import('@/pages/dashboard/Services'))
const Products = page(() => import('@/pages/dashboard/Products'))
const Orders = page(() => import('@/pages/dashboard/Orders'))
const SeoDomains = page(() => import('@/pages/dashboard/SeoDomains'))
const Connections = page(() => import('@/pages/dashboard/Connections'))
const WhatsAppInbox = page(() => import('@/pages/dashboard/WhatsAppInbox'))
const StoreSettings = page(() => import('@/pages/dashboard/StoreSettings'))
const Customers = page(() => import('@/pages/dashboard/Customers'))
const Leads = page(() => import('@/pages/dashboard/Leads'))
const Bookings = page(() => import('@/pages/dashboard/Bookings'))
const Reviews = page(() => import('@/pages/dashboard/Reviews'))
const Payments = page(() => import('@/pages/dashboard/Payments'))
const Marketing = page(() => import('@/pages/dashboard/Marketing'))
const Analytics = page(() => import('@/pages/dashboard/Analytics'))
const AI = page(() => import('@/pages/dashboard/AI'))
const Settings = page(() => import('@/pages/dashboard/Settings'))
const AnalyticsOverview = page(() => import('@/pages/analytics-suite/AnalyticsOverview'))
const OrganizationAccessPage = page(() => import('@/pages/analytics-suite/OrganizationAccessPage'))
const DataIngestionPage = page(() => import('@/pages/analytics-suite/DataIngestionPage'))
const FinancialIntelligencePage = page(() => import('@/pages/analytics-suite/FinancialIntelligencePage'))
const CommercialIntelligencePage = page(() => import('@/pages/analytics-suite/CommercialIntelligencePage'))
const PredictiveAnalyticsPage = page(() => import('@/pages/analytics-suite/PredictiveAnalyticsPage'))
const AiAnalystPage = page(() => import('@/pages/analytics-suite/AiAnalystPage'))
const EnterpriseGovernancePage = page(() => import('@/pages/analytics-suite/EnterpriseGovernancePage'))
const BiExplorerPage = page(() => import('@/pages/analytics-suite/BiExplorerPage'))
const PipelinesPage = page(() => import('@/pages/analytics-suite/PipelinesPage'))
const DataManagementPage = page(() => import('@/pages/analytics-suite/DataManagementPage'))
const DatasetAnalyzePage = page(() => import('@/pages/analytics-suite/DatasetAnalyzePage'))
const SynchronisationPage = page(() => import('@/pages/analytics-suite/SynchronisationPage'))
const AnalyticsBillingPage = page(() => import('@/pages/analytics-suite/AnalyticsBillingPage'))
const AnalyticsAcceptInvitePage = page(() => import('@/pages/analytics-suite/AnalyticsAcceptInvitePage'))
const AnalyticsOnboardingPage = page(() => import('@/pages/analytics-suite/AnalyticsOnboardingPage'))
const AdvancedAnalyticsPage = page(() => import('@/pages/analytics-suite/AdvancedAnalyticsPage'))
const FlowPilotLayout = lazy(() => import('@/layouts/FlowPilotLayout'))
const FlowPilotOverview = page(() => import('@/pages/flowpilot/FlowPilotOverview'))
const CustomerOpsPage = page(() => import('@/pages/flowpilot/CustomerOpsPage'))
const InvoiceOpsPage = page(() => import('@/pages/flowpilot/InvoiceOpsPage'))
const ApprovalsPage = page(() => import('@/pages/flowpilot/ApprovalsPage'))
const AutomationsIntegrationsPage = page(() => import('@/pages/flowpilot/AutomationsIntegrationsPage'))
const FlowPilotAnalyticsPage = page(() => import('@/pages/flowpilot/FlowPilotAnalyticsPage'))
const FlowPilotSettingsPage = lazy(() => import('@/pages/flowpilot/FlowPilotSettingsAuditPage').then((m) => ({ default: m.FlowPilotSettingsPage })))
const FlowPilotAuditPage = lazy(() => import('@/pages/flowpilot/FlowPilotSettingsAuditPage').then((m) => ({ default: m.FlowPilotAuditPage })))
const TemplatesPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.TemplatesPage })))
const RunsLogsPage = lazy(() => import('@/pages/flowpilot/RunsLogsPage'))
const ExceptionsPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.ExceptionsPage })))
const ConnectorsPage = lazy(() => import('@/pages/flowpilot/ConnectorsPage'))
const DataSourcesPage = lazy(() => import('@/pages/flowpilot/DataSourcesPage'))
const TeamPermissionsPage = lazy(() => import('@/pages/flowpilot/TeamPage'))
const NotificationsPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.NotificationsPage })))
const UsageBillingPage = lazy(() => import('@/pages/flowpilot/UsageBillingPage'))
const SystemSettingsPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.SystemSettingsPage })))
const VoiceLayout = lazy(() => import('@/layouts/VoiceLayout'))
const VoiceDashboard = page(() => import('@/pages/voice/VoiceDashboard'))
const VoiceAnalyticsPage = page(() => import('@/pages/voice/VoiceAnalyticsPage'))
const VoiceOnboardingPage = page(() => import('@/pages/voice/VoiceOnboardingPage'))
const VoiceAgentsPage = page(() => import('@/pages/voice/VoiceAgentsPage'))
const VoiceNumbersPage = page(() => import('@/pages/voice/VoiceNumbersPage'))
const VoiceKnowledgePage = page(() => import('@/pages/voice/VoiceKnowledgePage'))
const VoiceIntegrationsPage = page(() => import('@/pages/voice/VoiceIntegrationsPage'))
const VoiceConversationsPage = page(() => import('@/pages/voice/VoiceConversationsPage'))
const VoiceSettingsPage = page(() => import('@/pages/voice/VoiceSettingsPage'))
const VoiceTeamPage = page(() => import('@/pages/voice/VoiceTeamPage'))
const VoiceBillingPage = page(() => import('@/pages/voice/VoiceBillingPage'))
const VoiceAuditLogsPage = page(() => import('@/pages/voice/VoiceAuditLogsPage'))
const VoicePlatformPage = page(() => import('@/pages/voice/VoicePlatformPage'))
const IamSecurityCenterPage = page(() => import('@/pages/admin/IamSecurityCenterPage'))
const VoiceLiveMonitorPage = page(() => import('@/pages/voice/VoiceLiveMonitorPage'))
const VoiceTransfersPage = page(() => import('@/pages/voice/VoiceTransfersPage'))
const VoiceCallLogsPage = page(() => import('@/pages/voice/VoiceCallLogsPage'))
const VoiceSchedulesPage = page(() => import('@/pages/voice/VoiceSchedulesPage'))
const VoiceCallsPage = lazy(() => import('@/pages/voice/VoiceCallsCampaignsPage').then((m) => ({ default: m.VoiceCallsPage })))
const VoiceCampaignsPage = lazy(() => import('@/pages/voice/VoiceCallsCampaignsPage').then((m) => ({ default: m.VoiceCampaignsPage })))
const adm = <K extends string>(k: K) => lazy(() => import('@/pages/admin/Admin').then((m) => ({ default: (m as unknown as Record<K, React.ComponentType>)[k] })))
const AdminDashboard = adm('AdminDashboard'), AdminBusinesses = adm('AdminBusinesses'), AdminNewBusiness = adm('AdminNewBusiness'), AdminBusinessDetail = adm('AdminBusinessDetail'),
  AdminSales = adm('AdminSales'), AdminSupport = adm('AdminSupport'), AdminPlans = adm('AdminPlans'), AdminAudit = adm('AdminAudit'),
  AdminOrders = adm('AdminOrders'), AdminSubscriptions = adm('AdminSubscriptions'), AdminStorefronts = adm('AdminStorefronts'),
  AdminCategories = adm('AdminCategories'), AdminNotifications = adm('AdminNotifications'), AdminStaff = adm('AdminStaff'),
  AdminAnalytics = adm('AdminAnalytics'), AdminHealth = adm('AdminHealth'), AdminSettings = adm('AdminSettings')

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } })

function DashboardLegacyRedirect() {
  const { pathname, search, hash } = useLocation()
  const sub = pathname.replace(/^\/dashboard/, '')
  return <Navigate to={`/aqivo-store/dashboard${sub}${search}${hash}`} replace />
}

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    } else {
      const el = document.getElementById(hash.slice(1))
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' })
      } else {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      }
    }
  }, [pathname, hash])
  return null
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <BrowserRouter>
                <ScrollToTop />
                <RouteSeoManager />
                <Suspense fallback={<PageLoading />}>
                  <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/aqivo-store" element={<StoreLanding />} />
                <Route path="/solutions" element={<PublicLayout><Solutions /></PublicLayout>} />
                <Route path="/services" element={<PublicLayout><ServicesPage /></PublicLayout>} />
                <Route path="/products" element={<PublicLayout><ProductsPage /></PublicLayout>} />
                <Route path="/products/:slug" element={<PublicLayout><ProductDetailPage /></PublicLayout>} />
                <Route path="/store/auth" element={<StoreAuthPage />} />
                <Route path="/products/aqivo-store/auth" element={<StoreAuthPage />} />
                <Route path="/unitflow/auth" element={<UnitflowAuthPage />} />
                <Route path="/products/unitflow/auth" element={<UnitflowAuthPage />} />
                <Route path="/analytics-suite/auth" element={<AnalyticsAuthPage />} />
                <Route path="/analytics-suite/login" element={<AnalyticsAuthPage />} />
                <Route path="/analytics-suite/register" element={<AnalyticsAuthPage />} />
                <Route path="/analytics-suite/verify-email" element={<VerifyEmailPage />} />
                <Route path="/analytics-suite/forgot-password" element={<ForgotPage />} />
                <Route path="/analytics-suite/reset-password" element={<ResetPage />} />
                <Route path="/analytics-suite/invitation/accept" element={<AnalyticsAcceptInvitePage />} />
                <Route path="/analytics-suite/onboarding" element={<AnalyticsOnboardingPage />} />
                <Route path="/products/aqivo-analytics/auth" element={<AnalyticsAuthPage />} />
                <Route path="/flowpilot/auth" element={<FlowPilotAuthPage />} />
                <Route path="/automate/auth" element={<FlowPilotAuthPage />} />
                <Route path="/products/flowpilot-ai/auth" element={<FlowPilotAuthPage />} />
                <Route path="/voice/auth" element={<VoiceAuthPage />} />
                <Route path="/products/aqivo-voice/auth" element={<VoiceAuthPage />} />
                <Route path="/products/:slug/auth" element={<ProductAuthPage />} />
                <Route path="/tools" element={<PublicLayout><FreeToolsPage /></PublicLayout>} />
                <Route path="/industries" element={<PublicLayout><IndustriesPage /></PublicLayout>} />
                <Route path="/insights" element={<PublicLayout><InsightsPage /></PublicLayout>} />
                <Route path="/about" element={<PublicLayout><AboutPage /></PublicLayout>} />
                <Route path="/contact" element={<PublicLayout><ContactPage /></PublicLayout>} />
                <Route path="/ethical-architecture" element={<PublicLayout><EthicalArchitecture /></PublicLayout>} />
                <Route path="/confidentiality-security" element={<PublicLayout><ConfidentialitySecurity /></PublicLayout>} />
                <Route path="/templates" element={<Templates />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/verify-phone" element={<VerifyPhonePage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/forgot-password" element={<ForgotPage />} />
                <Route path="/reset-password" element={<ResetPage />} />
                <Route path="/onboarding" element={<Onboarding />} />
                <Route path="/dashboard" element={<Navigate to="/aqivo-store/dashboard" replace />} />
                <Route path="/dashboard/*" element={<DashboardLegacyRedirect />} />
                <Route path="/aqivo-store/dashboard" element={<DashboardLayout />}>
                  <Route index element={<Home />} />
                  <Route path="business" element={<MyBusiness />} />
                  <Route path="website" element={<WebsitePage />} />
                  <Route path="orders" element={<Orders />} />
                  <Route path="products" element={<Products />} />
                  <Route path="store" element={<StoreSettings />} />
                  <Route path="seo" element={<SeoDomains />} />
                  <Route path="connections" element={<Connections />} />
                  <Route path="whatsapp" element={<WhatsAppInbox />} />
                  <Route path="services" element={<Services />} />
                  <Route path="customers" element={<Customers />} />
                  <Route path="leads" element={<Leads />} />
                  <Route path="bookings" element={<Bookings />} />
                  <Route path="reviews" element={<Reviews />} />
                  <Route path="payments" element={<Payments />} />
                  <Route path="marketing" element={<Marketing />} />
                  <Route path="analytics" element={<Analytics />} />
                  <Route path="ai" element={<AI />} />
                  <Route path="settings" element={<Settings />} />
                </Route>
                <Route path="/analytics-suite" element={<AnalyticsLayout />}>
                  <Route index element={<AnalyticsOverview />} />
                  <Route path="financials" element={<FinancialIntelligencePage />} />
                  <Route path="financials/revenue" element={<FinancialIntelligencePage />} />
                  <Route path="financials/expenses" element={<FinancialIntelligencePage />} />
                  <Route path="financials/profitability" element={<FinancialIntelligencePage />} />
                  <Route path="financials/cash-flow" element={<FinancialIntelligencePage />} />
                  <Route path="financials/statements" element={<FinancialIntelligencePage />} />
                  <Route path="financials/receivables" element={<FinancialIntelligencePage />} />
                  <Route path="financials/payables" element={<FinancialIntelligencePage />} />
                  <Route path="financials/budgets" element={<FinancialIntelligencePage />} />
                  <Route path="financials/forecasts" element={<FinancialIntelligencePage />} />
                  <Route path="financials/variance" element={<FinancialIntelligencePage />} />
                  <Route path="financials/reports" element={<FinancialIntelligencePage />} />
                  <Route path="financials/transactions" element={<FinancialIntelligencePage />} />
                  <Route path="commercial" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/sales" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/customers" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/segments" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/products" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/marketing" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/channels" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/funnel" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/retention" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/churn" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/geography" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/sales-team" element={<CommercialIntelligencePage />} />
                  <Route path="commercial/reports" element={<CommercialIntelligencePage />} />
                  <Route path="forecast-ai" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/forecasts" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/revenue" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/demand" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/customers" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/churn" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/clv" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/experiments" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/models" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/models/:modelId" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/training" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/evaluation" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/deployments" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/predictions" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/monitoring" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/scenarios" element={<PredictiveAnalyticsPage />} />
                  <Route path="forecast-ai/explainability" element={<PredictiveAnalyticsPage />} />
                  <Route path="ai-analyst" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/chat" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/history" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/saved" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/insights" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/reports" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/queries" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/knowledge" element={<AiAnalystPage />} />
                  <Route path="ai-analyst/settings" element={<AiAnalystPage />} />
                  <Route path="billing" element={<AnalyticsBillingPage />} />
                  <Route path="billing/overview" element={<AnalyticsBillingPage />} />
                  <Route path="billing/plans" element={<AnalyticsBillingPage />} />
                  <Route path="billing/plans/:planId" element={<AnalyticsBillingPage />} />
                  <Route path="billing/subscription" element={<AnalyticsBillingPage />} />
                  <Route path="billing/subscription/change" element={<AnalyticsBillingPage />} />
                  <Route path="billing/subscription/cancel" element={<AnalyticsBillingPage />} />
                  <Route path="billing/subscription/history" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/analytics" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/ai" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/api" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/data" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/storage" element={<AnalyticsBillingPage />} />
                  <Route path="billing/usage/seats" element={<AnalyticsBillingPage />} />
                  <Route path="billing/limits" element={<AnalyticsBillingPage />} />
                  <Route path="billing/quotas" element={<AnalyticsBillingPage />} />
                  <Route path="billing/invoices" element={<AnalyticsBillingPage />} />
                  <Route path="billing/invoices/:invoiceId" element={<AnalyticsBillingPage />} />
                  <Route path="billing/payments" element={<AnalyticsBillingPage />} />
                  <Route path="billing/payment-methods" element={<AnalyticsBillingPage />} />
                  <Route path="billing/billing-profile" element={<AnalyticsBillingPage />} />
                  <Route path="billing/tax" element={<AnalyticsBillingPage />} />
                  <Route path="billing/notifications" element={<AnalyticsBillingPage />} />
                  <Route path="billing/settings" element={<AnalyticsBillingPage />} />
                  <Route path="enterprise" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/overview" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/users" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/roles" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/permissions" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/groups" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/sessions" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/access/service-accounts" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/classification" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/catalog" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/ownership" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/stewardship" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/policies" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/data-governance/lineage" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security/audit-logs" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security/events" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security/risks" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security/alerts" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/security/investigations" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/compliance" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/compliance/frameworks" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/compliance/controls" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/compliance/evidence" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/compliance/assessments" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/privacy" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/privacy/requests" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/privacy/consent" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/policies" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/policies/:policyId" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/retention" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/retention/rules" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/retention/records" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/approvals" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/approvals/:requestId" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/reports" element={<EnterpriseGovernancePage />} />
                  <Route path="enterprise/settings" element={<EnterpriseGovernancePage />} />
                  <Route path="organization" element={<OrganizationAccessPage />} />
                  <Route path="organization/profile" element={<OrganizationAccessPage />} />
                  <Route path="organization/workspaces" element={<OrganizationAccessPage />} />
                  <Route path="organization/members" element={<OrganizationAccessPage />} />
                  <Route path="organization/invitations" element={<OrganizationAccessPage />} />
                  <Route path="organization/roles" element={<OrganizationAccessPage />} />
                  <Route path="organization/permissions" element={<OrganizationAccessPage />} />
                  <Route path="organization/settings" element={<OrganizationAccessPage />} />
                  <Route path="organization/activity" element={<OrganizationAccessPage />} />
                  <Route path="data" element={<DataManagementPage />} />
                  <Route path="data/overview" element={<DataManagementPage />} />
                  <Route path="data/sources" element={<DataManagementPage />} />
                  <Route path="data/sources/:sourceId" element={<DataManagementPage />} />
                  <Route path="data/connectors" element={<DataManagementPage />} />
                  <Route path="data/ingestion" element={<DataManagementPage />} />
                  <Route path="data/datasets" element={<DataManagementPage />} />
                  <Route path="data/datasets/:datasetId" element={<DataManagementPage />} />
                  <Route path="data/datasets/:datasetId/schema" element={<DataManagementPage />} />
                  <Route path="data/datasets/:datasetId/preview" element={<DataManagementPage />} />
                  <Route path="data/datasets/:datasetId/profile" element={<DataManagementPage />} />
                  <Route path="data/datasets/:datasetId/analyze" element={<DatasetAnalyzePage />} />
                  <Route path="data/synchronisation" element={<SynchronisationPage />} />
                  <Route path="data/preparation" element={<DataManagementPage />} />
                  <Route path="data/transformations" element={<DataManagementPage />} />
                  <Route path="data/transformations/:transformationId" element={<DataManagementPage />} />
                  <Route path="data/pipelines" element={<DataManagementPage />} />
                  <Route path="data/pipelines/:pipelineId" element={<DataManagementPage />} />
                  <Route path="data/pipelines/:pipelineId/runs" element={<DataManagementPage />} />
                  <Route path="data/orchestration" element={<DataManagementPage />} />
                  <Route path="data/schedules" element={<DataManagementPage />} />
                  <Route path="data/refresh" element={<DataManagementPage />} />
                  <Route path="data/quality" element={<DataManagementPage />} />
                  <Route path="data/quality/rules" element={<DataManagementPage />} />
                  <Route path="data/quality/issues" element={<DataManagementPage />} />
                  <Route path="data/lineage" element={<DataManagementPage />} />
                  <Route path="data/monitoring" element={<DataManagementPage />} />
                  <Route path="data/activity" element={<DataManagementPage />} />
                  <Route path="data/settings" element={<DataManagementPage />} />
                  <Route path="ingestion" element={<DataIngestionPage />} />
                  <Route path="pipelines" element={<PipelinesPage />} />
                  <Route path="bi" element={<BiExplorerPage />} />
                  <Route path="bi/builder" element={<BiExplorerPage />} />
                  <Route path="bi/reports/builder" element={<BiExplorerPage />} />
                  <Route path="advanced" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/explore" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/statistics" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/distributions" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/correlation" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/regression" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/hypothesis-testing" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/time-series" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/cohorts" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/anomalies" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/outliers" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/comparisons" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/workspaces" element={<AdvancedAnalyticsPage />} />
                  <Route path="advanced/history" element={<AdvancedAnalyticsPage />} />
                  <Route
                    path="*"
                    element={
                      <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-8 text-center space-y-3">
                        <h2 className="text-base font-semibold text-[#172033] dark:text-white">Analytics view not found</h2>
                        <p className="text-xs text-[#718096]">The requested Aqivo Analytics route does not exist.</p>
                        <Link
                          to="/analytics-suite"
                          className="inline-block rounded-md bg-[#0095D4] text-white px-4 py-1.5 text-xs font-medium"
                        >
                          Return to Overview
                        </Link>
                      </div>
                    }
                  />
                </Route>
                <Route path="/automate" element={<FlowPilotLayout />}>
                  <Route index element={<FlowPilotOverview />} />
                  <Route path="workflows" element={<AutomationsIntegrationsPage />} />
                  <Route path="workflows/:workflowId" element={<AutomationsIntegrationsPage />} />
                  <Route path="templates" element={<TemplatesPage />} />
                  <Route path="customer-ops" element={<CustomerOpsPage />} />
                  <Route path="ai-config" element={<FlowPilotSettingsPage />} />
                  <Route path="approvals" element={<ApprovalsPage />} />
                  <Route path="invoice-ops" element={<InvoiceOpsPage />} />
                  <Route path="runs" element={<RunsLogsPage />} />
                  <Route path="exceptions" element={<ExceptionsPage />} />
                  <Route path="connectors" element={<ConnectorsPage />} />
                  <Route path="data-sources" element={<DataSourcesPage />} />
                  <Route path="team" element={<TeamPermissionsPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="billing" element={<UsageBillingPage />} />
                  <Route path="audit" element={<FlowPilotAuditPage />} />
                  <Route path="settings" element={<SystemSettingsPage />} />
                  <Route path="analytics" element={<FlowPilotAnalyticsPage />} />
                </Route>
                <Route path="/flowpilot" element={<FlowPilotLayout />}>
                  <Route index element={<FlowPilotOverview />} />
                  <Route path="workflows" element={<AutomationsIntegrationsPage />} />
                  <Route path="workflows/:workflowId" element={<AutomationsIntegrationsPage />} />
                  <Route path="templates" element={<TemplatesPage />} />
                  <Route path="customer-ops" element={<CustomerOpsPage />} />
                  <Route path="ai-config" element={<FlowPilotSettingsPage />} />
                  <Route path="approvals" element={<ApprovalsPage />} />
                  <Route path="invoice-ops" element={<InvoiceOpsPage />} />
                  <Route path="runs" element={<RunsLogsPage />} />
                  <Route path="exceptions" element={<ExceptionsPage />} />
                  <Route path="connectors" element={<ConnectorsPage />} />
                  <Route path="data-sources" element={<DataSourcesPage />} />
                  <Route path="team" element={<TeamPermissionsPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="billing" element={<UsageBillingPage />} />
                  <Route path="audit" element={<FlowPilotAuditPage />} />
                  <Route path="settings" element={<SystemSettingsPage />} />
                  <Route path="automations" element={<AutomationsIntegrationsPage />} />
                  <Route path="analytics" element={<FlowPilotAnalyticsPage />} />
                </Route>
                <Route path="/voice" element={<VoiceLayout />}>
                  <Route index element={<VoiceDashboard />} />
                  <Route path="onboarding" element={<VoiceOnboardingPage />} />
                  <Route path="agents" element={<VoiceAgentsPage />} />
                  <Route path="calls" element={<VoiceCallsPage />} />
                  <Route path="campaigns" element={<VoiceCampaignsPage />} />
                  <Route path="numbers" element={<VoiceNumbersPage />} />
                  <Route path="conversations" element={<VoiceConversationsPage />} />
                  <Route path="knowledge" element={<VoiceKnowledgePage />} />
                  <Route path="integrations" element={<VoiceIntegrationsPage />} />
                  <Route path="analytics" element={<VoiceAnalyticsPage />} />
                  <Route path="live" element={<VoiceLiveMonitorPage />} />
                  <Route path="transfers" element={<VoiceTransfersPage />} />
                  <Route path="logs" element={<VoiceCallLogsPage />} />
                  <Route path="schedules" element={<VoiceSchedulesPage />} />
                  <Route path="team" element={<VoiceTeamPage />} />
                  <Route path="billing" element={<VoiceBillingPage />} />
                  <Route path="audit" element={<VoiceAuditLogsPage />} />
                  <Route path="platform" element={<VoicePlatformPage />} />
                  <Route path="settings" element={<VoiceSettingsPage />} />
                </Route>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminDashboard />} />
                  <Route path="businesses" element={<AdminBusinesses />} />
                  <Route path="merchants" element={<Navigate to="/admin/businesses" replace />} />
                  <Route path="businesses/new" element={<AdminNewBusiness />} />
                  <Route path="businesses/:id" element={<AdminBusinessDetail />} />
                  <Route path="orders" element={<AdminOrders />} />
                  <Route path="subscriptions" element={<AdminSubscriptions />} />
                  <Route path="storefronts" element={<AdminStorefronts />} />
                  <Route path="categories" element={<AdminCategories />} />
                  <Route path="sales" element={<AdminSales />} />
                  <Route path="support" element={<AdminSupport />} />
                  <Route path="notifications" element={<AdminNotifications />} />
                  <Route path="analytics" element={<AdminAnalytics />} />
                  <Route path="staff" element={<AdminStaff />} />
                  <Route path="iam" element={<IamSecurityCenterPage />} />
                  <Route path="health" element={<AdminHealth />} />
                  <Route path="settings" element={<AdminSettings />} />
                  <Route path="plans" element={<AdminPlans />} />
                  <Route path="audit" element={<AdminAudit />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
      </ThemeProvider>
      </MotionConfig>
    </QueryClientProvider>
  )
}
