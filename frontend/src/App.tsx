import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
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
const Solutions = lazy(() => import('@/pages/Solutions'))
const ServicesPage = lazy(() => import('@/pages/Services'))
const ProductsPage = lazy(() => import('@/pages/Products'))
const ProductDetailPage = lazy(() => import('@/pages/ProductDetail'))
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
const ForecastReportsAiPage = page(() => import('@/pages/analytics-suite/ForecastReportsAiPage'))
const EnterpriseGovernancePage = page(() => import('@/pages/analytics-suite/EnterpriseGovernancePage'))
const FlowPilotLayout = lazy(() => import('@/layouts/FlowPilotLayout'))
const FlowPilotOverview = page(() => import('@/pages/flowpilot/FlowPilotOverview'))
const CustomerOpsPage = page(() => import('@/pages/flowpilot/CustomerOpsPage'))
const InvoiceOpsPage = page(() => import('@/pages/flowpilot/InvoiceOpsPage'))
const ApprovalsPage = page(() => import('@/pages/flowpilot/ApprovalsPage'))
const AutomationsIntegrationsPage = page(() => import('@/pages/flowpilot/AutomationsIntegrationsPage'))
const FlowPilotSettingsPage = lazy(() => import('@/pages/flowpilot/FlowPilotSettingsAuditPage').then((m) => ({ default: m.FlowPilotSettingsPage })))
const FlowPilotAuditPage = lazy(() => import('@/pages/flowpilot/FlowPilotSettingsAuditPage').then((m) => ({ default: m.FlowPilotAuditPage })))
const TemplatesPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.TemplatesPage })))
const RunsLogsPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.RunsLogsPage })))
const ExceptionsPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.ExceptionsPage })))
const ConnectorsPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.ConnectorsPage })))
const DataSourcesPage = lazy(() => import('@/pages/flowpilot/FlowPilotOperationsPages').then((m) => ({ default: m.DataSourcesPage })))
const TeamPermissionsPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.TeamPermissionsPage })))
const NotificationsPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.NotificationsPage })))
const UsageBillingPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.UsageBillingPage })))
const SystemSettingsPage = lazy(() => import('@/pages/flowpilot/FlowPilotAdminPages').then((m) => ({ default: m.SystemSettingsPage })))
const adm = <K extends string>(k: K) => lazy(() => import('@/pages/admin/Admin').then((m) => ({ default: (m as unknown as Record<K, React.ComponentType>)[k] })))
const AdminDashboard = adm('AdminDashboard'), AdminBusinesses = adm('AdminBusinesses'), AdminNewBusiness = adm('AdminNewBusiness'), AdminBusinessDetail = adm('AdminBusinessDetail'),
  AdminSales = adm('AdminSales'), AdminSupport = adm('AdminSupport'), AdminPlans = adm('AdminPlans'), AdminAudit = adm('AdminAudit'),
  AdminOrders = adm('AdminOrders'), AdminSubscriptions = adm('AdminSubscriptions'), AdminStorefronts = adm('AdminStorefronts'),
  AdminCategories = adm('AdminCategories'), AdminNotifications = adm('AdminNotifications'), AdminStaff = adm('AdminStaff'),
  AdminAnalytics = adm('AdminAnalytics'), AdminHealth = adm('AdminHealth'), AdminSettings = adm('AdminSettings')

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } })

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
                <Route path="/solutions" element={<PublicLayout><Solutions /></PublicLayout>} />
                <Route path="/services" element={<PublicLayout><ServicesPage /></PublicLayout>} />
                <Route path="/products" element={<PublicLayout><ProductsPage /></PublicLayout>} />
                <Route path="/products/:slug" element={<PublicLayout><ProductDetailPage /></PublicLayout>} />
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
                <Route path="/dashboard" element={<DashboardLayout />}>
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
                  <Route path="commercial" element={<CommercialIntelligencePage />} />
                  <Route path="forecast-ai" element={<ForecastReportsAiPage />} />
                  <Route path="enterprise" element={<EnterpriseGovernancePage />} />
                  <Route path="organization" element={<OrganizationAccessPage />} />
                  <Route path="ingestion" element={<DataIngestionPage />} />
                </Route>
                <Route path="/flowpilot" element={<FlowPilotLayout />}>
                  <Route index element={<FlowPilotOverview />} />
                  <Route path="workflows" element={<AutomationsIntegrationsPage />} />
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
