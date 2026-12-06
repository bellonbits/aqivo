import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  LockClosedIcon as Lock,
  ShieldCheckIcon as ShieldCheck,
  CheckCircleIcon as CheckCircle2,
  DocumentTextIcon as FileText,
  KeyIcon as Key,
  ServerIcon as Server,
  ArrowRightIcon as ArrowRight,
  EyeSlashIcon as EyeOff,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

export default function ConfidentialitySecurity() {
  return (
    <div className="space-y-20 sm:space-y-28 pb-24">
      {/* Full-Width Sky Hero Header */}
      <SkyPageHero
        eyebrow="Data Protection & IP Safeguards"
        title="Confidentiality, Intellectual Property & Security"
        subtitle="Your startup ideas, proprietary customer records, and system codebases represent your greatest commercial assets. We treat them with institutional security discipline from day one."
      />

      {/* Security Commitments Grid */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: 'Strict Mutual Non-Disclosure (NDA)',
              desc: 'Before any code is reviewed, database schema inspected, or commercial strategy discussed, we execute a legally binding Mutual Non-Disclosure Agreement safeguarding all disclosures.',
              icon: FileText,
              tag: 'Legal Protection',
            },
            {
              title: 'Zero Proprietary Data Training in AI',
              desc: 'When implementing LLMs or RAG systems, we enforce zero-data-retention enterprise API policies. Your corporate documents, customer chat logs, and embeddings are never ingested into external training corpora.',
              icon: EyeOff,
              tag: 'AI Privacy Shield',
            },
            {
              title: 'Granular Access & Multi-Factor Auth',
              desc: 'All development workstations and cloud environments enforce strict MFA, hardware security keys, ephemeral SSH certificates, and role-based access control (RBAC). No shared credentials.',
              icon: Key,
              tag: 'Credential Segregation',
            },
            {
              title: 'Encryption at Rest & in Transit',
              desc: 'All client databases, Redis caches, object storage buckets, and API communication channels enforce modern cryptographic protocols: TLS 1.3 in transit and AES-256 encryption at rest.',
              icon: Lock,
              tag: 'Cryptographic Integrity',
            },
            {
              title: 'Regulatory & Compliance Readiness',
              desc: 'We architect systems in alignment with the Kenya Data Protection Act (DPA), GDPR, and PCI-DSS compliance frameworks for secure payment processing and customer consent tracking.',
              icon: ShieldCheck,
              tag: 'Compliance Aligned',
            },
            {
              title: '100% Complete IP Assignment',
              desc: 'Every software line, database migration script, infrastructure manifest, and design token is assigned to your company with full copyright and intellectual property handover.',
              icon: Server,
              tag: 'Total IP Ownership',
            },
          ].map((item, idx) => {
            const Icon = item.icon
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: (idx % 3) * 0.1 }}
                className="bg-[#f4f5f7] dark:bg-[#0e1629] flex flex-col justify-between rounded-3xl p-6 sm:p-8 shadow-xs transition-all duration-300"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="grid size-12 place-items-center rounded-2xl bg-[#0a74cc]/10 text-[#0a74cc] border border-[#0a74cc]/20">
                      <Icon className="size-6" />
                    </div>
                    <span className="rounded-full bg-white dark:bg-[#080d1a] px-2.5 py-0.5 text-[11px] font-mono font-bold">
                      {item.tag}
                    </span>
                  </div>

                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">{item.title}</h2>
                  <p className="mt-3 text-xs sm:text-sm theme-muted leading-relaxed font-normal">{item.desc}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200 dark:border-white/10 flex items-center gap-2 text-xs font-mono font-semibold text-[#0a74cc] dark:text-[#7fb7ff]">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>Enforced Across All Engagements</span>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* NDA Request Box */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-3xl p-8 sm:p-14 text-center shadow-sm relative overflow-hidden">
          <div className="mx-auto max-w-2xl space-y-4">
            <span className="rounded-full bg-[#0a74cc]/10 border border-[#0a74cc]/30 px-3.5 py-1 text-xs font-mono font-semibold text-[#0a74cc]">
              Secure Onboarding
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight text-slate-900 dark:text-white">
              Request an NDA Prior to Initial Discussion
            </h2>
            <p className="text-sm sm:text-base theme-muted leading-relaxed font-normal">
              If your company requires an executed Non-Disclosure Agreement before sharing product roadmaps or system
              architecture, our team will countersign your standard NDA or provide our standard mutual NDA immediately.
            </p>
            <div className="pt-4 flex flex-wrap justify-center gap-4">
              <Link
                to="/contact?interest=strategy&nda=true"
                className="btn-brand inline-flex items-center gap-2 rounded-full px-8 py-3.5 text-sm sm:text-base font-bold shadow-lg hover:scale-105 transition"
              >
                <span>Request NDA & Discovery Call</span>
                <ArrowRight className="size-4" />
              </Link>
              <Link
                to="/ethical-architecture"
                className="btn-dark inline-flex items-center gap-2 rounded-full px-8 py-3.5 text-sm sm:text-base font-semibold transition"
              >
                <span>Review Ethical Architecture</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
