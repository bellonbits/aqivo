import SplitProductAuthShell from '@/components/auth/SplitProductAuthShell'

export default function VoiceAuthPage() {
  return (
    <SplitProductAuthShell
      productCode="aqivo-voice"
      productName="Aqivo Voice"
      heroHeadline="Every call understood"
      heroSubtitle="Log in to deploy voice agents, campaigns, and call intelligence."
      orgFieldLabel="Voice organization"
      orgPlaceholder="e.g. Nairobi Contact Center"
      bgGradient="linear-gradient(135deg, #4d453e 0%, #2f3842 55%, #1a2129 100%)"
      bgImageUrl="https://images.unsplash.com/photo-1590602847861-f357a9332bbc?auto=format&fit=crop&w=1800&q=85"
      backPath="/products/aqivo-voice"
      appPath="/voice"
    />
  )
}
