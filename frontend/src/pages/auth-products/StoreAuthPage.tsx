import SplitProductAuthShell from '@/components/auth/SplitProductAuthShell'

export default function StoreAuthPage() {
  return (
    <SplitProductAuthShell
      productCode="aqivo-store"
      productName="Aqivo Store"
      heroHeadline="Every big store starts small"
      heroSubtitle="Log in to manage your storefront, inventory, and orders."
      orgFieldLabel="Storefront name"
      orgPlaceholder="e.g. Kibo Essentials"
      bgGradient="linear-gradient(135deg, #6e5a49 0%, #4b3d32 50%, #2d241d 100%)"
      bgImageUrl="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1800&q=85"
      backPath="/aqivo-store"
      appPath="/aqivo-store/dashboard"
    />
  )
}
