import { PublicFooter } from '@/layouts/PublicLayout'
import Home from './Home'

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0f172a] dark:bg-[#080d1a] dark:text-zinc-100 transition-colors duration-200">
      <main className="flex-1">
        <Home />
      </main>
      <PublicFooter />
    </div>
  )
}
