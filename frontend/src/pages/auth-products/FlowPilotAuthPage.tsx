import SplitProductAuthShell from '@/components/auth/SplitProductAuthShell'

export default function FlowPilotAuthPage() {
  return (
    <SplitProductAuthShell
      productCode="flowpilot-ai"
      productName="Aqivo Automate"
      heroHeadline="Automate work, keep control"
      heroSubtitle="Log in to review AI drafts, invoices, and human approvals."
      orgFieldLabel="Operations workspace"
      orgPlaceholder="e.g. Harbour Operations"
      bgGradient="linear-gradient(135deg, #5c5346 0%, #3f3a34 55%, #23201c 100%)"
      bgImageUrl="https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1800&q=85"
      backPath="/products/flowpilot-ai"
      appPath="/flowpilot"
    />
  )
}
