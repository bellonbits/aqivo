import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalculatorIcon, CheckBadgeIcon, DocumentMagnifyingGlassIcon, ScaleIcon } from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

export default function FreeTools() {
  const [tab, setTab] = useState<'roi' | 'csv' | 'ratios'>('roi')

  // 1. Business ROI & Automation Calculator
  const [teamSize, setTeamSize] = useState(5)
  const [hoursPerWeek, setHoursPerWeek] = useState(12)
  const [hourlyCost, setHourlyCost] = useState(25)
  const [automationGainPct, setAutomationGainPct] = useState(65)

  const roiResult = useMemo(() => {
    const annualManualHours = teamSize * hoursPerWeek * 52
    const hoursSaved = Math.round(annualManualHours * (automationGainPct / 100))
    const annualSavings = Math.round(hoursSaved * hourlyCost)
    return { annualManualHours, hoursSaved, annualSavings }
  }, [teamSize, hoursPerWeek, hourlyCost, automationGainPct])

  // 2. CSV Data Quality Checker
  const [csvText, setCsvText] = useState(
    'date,type,amount,currency,category\n2026-11-01,REVENUE,4200,USD,Subscriptions\n2026-11-02,EXPENSE,,USD,Hosting\n2026-11-01,REVENUE,4200,USD,Subscriptions',
  )

  const csvAudit = useMemo(() => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) {
      return { totalRows: 0, columns: 0, missingCells: 0, duplicateRows: 0, healthScore: 100 }
    }
    const headers = lines[0].split(',')
    const seen = new Set<string>()
    let missingCells = 0
    let duplicateRows = 0
    for (const line of lines.slice(1)) {
      if (seen.has(line)) duplicateRows++
      seen.add(line)
      const cols = line.split(',')
      for (let i = 0; i < headers.length; i++) {
        if (!cols[i] || !cols[i].trim()) missingCells++
      }
    }
    const totalRows = lines.length - 1
    const totalCells = Math.max(1, totalRows * headers.length)
    const penalty = ((missingCells / totalCells) * 50) + ((duplicateRows / Math.max(1, totalRows)) * 50)
    const healthScore = Math.max(0, Math.round(100 - penalty))
    return { totalRows, columns: headers.length, missingCells, duplicateRows, healthScore }
  }, [csvText])

  // 3. Financial Ratio Calculator
  const [rev, setRev] = useState(120000)
  const [cogs, setCogs] = useState(42000)
  const [opex, setOpex] = useState(38000)
  const [currAssets, setCurrAssets] = useState(95000)
  const [currLiab, setCurrLiab] = useState(40000)

  const ratios = useMemo(() => {
    const grossProfit = rev - cogs
    const netProfit = grossProfit - opex
    const grossMargin = rev > 0 ? ((grossProfit / rev) * 100).toFixed(1) : '0.0'
    const netMargin = rev > 0 ? ((netProfit / rev) * 100).toFixed(1) : '0.0'
    const currentRatio = currLiab > 0 ? (currAssets / currLiab).toFixed(2) : '0.00'
    return { grossProfit, netProfit, grossMargin, netMargin, currentRatio }
  }, [rev, cogs, opex, currAssets, currLiab])

  return (
    <div className="bg-white dark:bg-[#080d1a]">
      <SkyPageHero
        eyebrow="Free Business & Data Tools"
        title="Interactive Calculators & Data Quality Tools"
        subtitle="Estimate automation ROI, audit CSV datasets for duplicates and missing values, and compute core financial ratios—no signup required."
      />

      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-16 space-y-8">
        {/* Tool Selector */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'roi', label: 'Business ROI Calculator', Icon: CalculatorIcon },
            { id: 'csv', label: 'CSV Data Quality Checker', Icon: DocumentMagnifyingGlassIcon },
            { id: 'ratios', label: 'Financial Ratio Calculator', Icon: ScaleIcon },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition ${
                tab === id
                  ? 'bg-[#0a74cc] text-white'
                  : 'bg-[#f4f5f7] dark:bg-[#0e1629] text-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>

        {tab === 'roi' && (
          <div className="grid gap-6 lg:grid-cols-2 rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-6 sm:p-8">
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Automation &amp; Reporting Inputs</h2>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Team Members Handling Reporting ({teamSize})
                <input type="range" min={1} max={50} value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value))} className="mt-1 w-full" />
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Manual Hours / Person / Week ({hoursPerWeek} hrs)
                <input type="range" min={1} max={40} value={hoursPerWeek} onChange={(e) => setHoursPerWeek(Number(e.target.value))} className="mt-1 w-full" />
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Loaded Hourly Cost (USD {hourlyCost})
                <input type="number" min={1} value={hourlyCost} onChange={(e) => setHourlyCost(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 text-sm" />
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Expected Automation Reduction ({automationGainPct}%)
                <input type="range" min={20} max={90} value={automationGainPct} onChange={(e) => setAutomationGainPct(Number(e.target.value))} className="mt-1 w-full" />
              </label>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#080d1a] p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0a74cc]">Estimated Annual Impact</p>
                <div>
                  <p className="text-xs text-slate-500">Projected Annual Cost Savings</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-white">${roiResult.annualSavings.toLocaleString()}</p>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-white/10">
                  <div>
                    <p className="text-xs text-slate-500">Hours Reclaimed / Year</p>
                    <p className="text-xl font-bold">{roiResult.hoursSaved.toLocaleString()} hrs</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Current Manual Effort</p>
                    <p className="text-xl font-bold">{roiResult.annualManualHours.toLocaleString()} hrs</p>
                  </div>
                </div>
              </div>
              <Link to="/contact" className="inline-flex items-center justify-center rounded-full bg-[#0a74cc] px-5 py-2.5 text-xs font-bold text-white">
                Book an Automation Consultation
              </Link>
            </div>
          </div>
        )}

        {tab === 'csv' && (
          <div className="grid gap-6 lg:grid-cols-2 rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-6 sm:p-8">
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Paste or Upload CSV Sample</h2>
              <input
                type="file"
                accept=".csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file) setCsvText(await file.text())
                }}
                className="block w-full text-xs text-slate-500"
              />
              <textarea
                rows={8}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] p-3 font-mono text-xs"
              />
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#080d1a] p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0a74cc]">
                  <CheckBadgeIcon className="size-4" /> Instant Quality Audit
                </div>
                <p className="text-3xl font-bold">{csvAudit.healthScore}% Health Score</p>
                <div className="grid grid-cols-2 gap-3 text-xs pt-2">
                  <div className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 p-3"><span className="text-slate-500 block">Data Rows</span><span className="text-base font-bold">{csvAudit.totalRows}</span></div>
                  <div className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 p-3"><span className="text-slate-500 block">Columns</span><span className="text-base font-bold">{csvAudit.columns}</span></div>
                  <div className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 p-3"><span className="text-slate-500 block">Missing Cells</span><span className="text-base font-bold text-amber-600">{csvAudit.missingCells}</span></div>
                  <div className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 p-3"><span className="text-slate-500 block">Duplicate Rows</span><span className="text-base font-bold text-rose-600">{csvAudit.duplicateRows}</span></div>
                </div>
              </div>
              <Link to="/products/aqivo-analytics" className="inline-flex items-center justify-center rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-5 py-2.5 text-xs font-bold">
                Deduplicate &amp; Normalize in Aqivo Analytics
              </Link>
            </div>
          </div>
        )}

        {tab === 'ratios' && (
          <div className="grid gap-6 lg:grid-cols-2 rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-6 sm:p-8">
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Revenue', val: rev, set: setRev },
                { label: 'Cost of Goods Sold', val: cogs, set: setCogs },
                { label: 'Operating Expenses', val: opex, set: setOpex },
                { label: 'Current Assets', val: currAssets, set: setCurrAssets },
                { label: 'Current Liabilities', val: currLiab, set: setCurrLiab },
              ].map((f) => (
                <label key={f.label} className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {f.label}
                  <input type="number" value={f.val} onChange={(e) => f.set(Number(e.target.value) || 0)} className="mt-1 w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 text-sm" />
                </label>
              ))}
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#080d1a] p-6 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0a74cc]">Computed Financial Ratios</p>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/10 text-sm"><span>Gross Profit</span><span className="font-bold">{ratios.grossProfit.toLocaleString()} ({ratios.grossMargin}%)</span></div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/10 text-sm"><span>Net Profit</span><span className="font-bold">{ratios.netProfit.toLocaleString()} ({ratios.netMargin}%)</span></div>
              <div className="flex justify-between py-2 text-sm"><span>Current Ratio</span><span className="font-bold">{ratios.currentRatio}x</span></div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
