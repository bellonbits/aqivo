import SplitProductAuthShell from '@/components/auth/SplitProductAuthShell'

export default function UnitflowAuthPage() {
  return (
    <SplitProductAuthShell
      productCode="unitflow"
      productName="Unitflow"
      heroHeadline="Property management, simplified"
      heroSubtitle="Log in to organize portfolios, tenants, leases, and performance."
      orgFieldLabel="Portfolio name"
      orgPlaceholder="e.g. Kilimani Residences"
      bgGradient="linear-gradient(135deg, #5e5147 0%, #3d4849 55%, #232a2c 100%)"
      bgImageUrl="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1800&q=85"
      backPath="/products/unitflow"
      appPath="http://143.198.30.249:8088/"
    />
  )
}
