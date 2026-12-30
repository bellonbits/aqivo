import { Hero, SiteNav } from './landing/Hero'
import {
  Categories,
  EarlyAccess,
  Faq,
  Features,
  FinalCta,
  HowItWorks,
  Messaging,
  OrderManagement,
  PaymentsBlock,
  Pillars,
  Pricing,
  ProfileDemo,
  SiteFooter,
  WhatsAppOrdering,
} from './landing/Sections'

export default function StoreLanding() {
  return (
    <div className="min-h-screen bg-[#f5f7ff] text-ink antialiased">
      <SiteNav />
      <main>
        <Hero />
        <Pillars />
        <Categories />
        <HowItWorks />
        <ProfileDemo />
        <WhatsAppOrdering />
        <OrderManagement />
        <PaymentsBlock />
        <Messaging />
        <Features />
        <Pricing />
        <EarlyAccess />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  )
}
