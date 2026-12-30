import SplitProductAuthShell from '@/components/auth/SplitProductAuthShell'

export default function AnalyticsAuthPage() {
  return (
    <SplitProductAuthShell
      productCode="aqivo-analytics"
      productName="Aqivo Analytics"
      heroHeadline="Every clear decision starts here"
      heroSubtitle="Log in to monitor financial position, cash flow, and forecasts."
      orgFieldLabel="Company or group name"
      orgPlaceholder="e.g. Horizon Holdings Ltd"
      bgGradient="linear-gradient(135deg, #4b5563 0%, #334155 55%, #1e293b 100%)"
      bgImageUrl="https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1800&q=85"
      backPath="/products/aqivo-analytics"
      appPath="/analytics-suite"
    />
  )
}
