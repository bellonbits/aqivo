import { useMemo, useRef, useState } from 'react'
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  PlayIcon,
  RocketLaunchIcon,
  TrashIcon,
} from '@heroicons/react/24/outline'
import {
  NODE_CATALOG,
  type NodeCatalogEntry,
  type WorkflowGraph,
  type WorkflowGraphNode,
  type WorkflowNodeCategory,
} from './workflowTypes'

const CATEGORY_META: Record<WorkflowNodeCategory, { label: string; color: string; badge: string }> = {
  trigger: { label: 'Triggers', color: 'border-l-[#00BFFF]', badge: 'bg-sky-500/10 text-[#0095D4]' },
  ai: { label: 'AI Processing', color: 'border-l-violet-500', badge: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
  condition: { label: 'Conditions', color: 'border-l-amber-500', badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
  action: { label: 'Actions', color: 'border-l-emerald-500', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
  integration: { label: 'Integrations', color: 'border-l-indigo-500', badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
  utility: { label: 'Utilities', color: 'border-l-slate-400', badge: 'bg-slate-500/10 text-slate-600 dark:text-slate-300' },
}

export function WorkflowValidationPanel({
  validation,
  testResult,
}: {
  validation: { valid: boolean; errors: string[]; warnings: string[] } | null
  testResult: { mode: string; node_results: Array<{ node_id: string; label: string; status: string; note: string }> } | null
}) {
  if (!validation && !testResult) return null
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3 text-xs space-y-2">
      {validation && (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            {validation.valid ? (
              <CheckCircleIcon className="size-4 text-emerald-600" />
            ) : (
              <ExclamationTriangleIcon className="size-4 text-rose-600" />
            )}
            <span className={validation.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
              {validation.valid ? 'Workflow configuration is valid' : 'Validation found configuration issues'}
            </span>
          </div>
          {validation.errors.map((err, i) => (
            <p key={i} className="text-[11px] text-rose-600 dark:text-rose-400 pl-5">• {err}</p>
          ))}
          {validation.warnings.map((w, i) => (
            <p key={i} className="text-[11px] text-amber-600 dark:text-amber-400 pl-5">• {w}</p>
          ))}
        </div>
      )}
      {testResult && (
        <div className="border-t border-[#E7ECF2] dark:border-white/10 pt-2 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#0095D4]">
            Controlled Dry-Run Results ({testResult.node_results.length} nodes)
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {testResult.node_results.map((r) => (
              <div key={r.node_id} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{r.label}</span>
                  <span className="text-[10px] font-semibold text-emerald-600">{r.status}</span>
                </div>
                <p className="text-[10px] text-[#718096] truncate">{r.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function WorkflowBuilder({
  workflowName,
  graph,
  saving,
  canEdit,
  canPublish,
  onChange,
  onSave,
  onValidate,
  onTest,
  onPublish,
}: {
  workflowName: string
  graph: WorkflowGraph
  saving: boolean
  canEdit: boolean
  canPublish: boolean
  onChange: (g: WorkflowGraph) => void
  onSave: () => void
  onValidate: () => void
  onTest: () => void
  onPublish: () => void
}) {
  const [history, setHistory] = useState<WorkflowGraph[]>([])
  const [future, setFuture] = useState<WorkflowGraph[]>([])
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(graph.nodes[0]?.id || null)
  const [connectFromId, setConnectFromId] = useState<string | null>(null)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const draggingRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)

  const commitGraph = (next: WorkflowGraph) => {
    setHistory((h) => [...h.slice(-19), graph])
    setFuture([])
    onChange(next)
  }

  const undo = () => {
    if (!history.length) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setFuture((f) => [graph, ...f])
    onChange(prev)
  }

  const redo = () => {
    if (!future.length) return
    const next = future[0]
    setFuture((f) => f.slice(1))
    setHistory((h) => [...h, graph])
    onChange(next)
  }

  const addNodeAt = (entry: NodeCatalogEntry, x: number, y: number) => {
    if (!canEdit) return
    const id = `n_${Date.now().toString(36)}`
    const newNode: WorkflowGraphNode = {
      id,
      x: Math.max(20, Math.round(x)),
      y: Math.max(20, Math.round(y)),
      data: {
        label: entry.label,
        category: entry.category,
        nodeType: entry.nodeType,
        description: entry.description,
        requiredConfigKey: entry.requiredConfigKey,
        config: { ...entry.defaultConfig },
        errorHandling: 'RETRY',
        retryCount: 3,
        timeoutSec: 60,
        planned: entry.planned,
      },
    }
    const nextEdges = [...graph.edges]
    if (selectedNodeId && graph.nodes.some((n) => n.id === selectedNodeId)) {
      nextEdges.push({ id: `e_${selectedNodeId}_${id}`, source: selectedNodeId, target: id })
    }
    commitGraph({ nodes: [...graph.nodes, newNode], edges: nextEdges })
    setSelectedNodeId(id)
  }

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) || null,
    [graph.nodes, selectedNodeId]
  )

  const filteredCatalog = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase()
    if (!q) return NODE_CATALOG
    return NODE_CATALOG.filter((n) => n.label.toLowerCase().includes(q) || n.category.toLowerCase().includes(q))
  }, [paletteQuery])

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] overflow-hidden flex flex-col">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7ECF2] dark:border-white/10 px-3.5 py-2.5 bg-[#F7F9FC] dark:bg-[#0B1220] text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#172033] dark:text-white">{workflowName}</span>
          <span className="rounded bg-slate-200/70 dark:bg-white/10 px-1.5 py-0.5 text-[10px] text-[#718096]">
            {graph.nodes.length} nodes · {graph.edges.length} edges
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={undo} disabled={!history.length} title="Undo" className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1.5 disabled:opacity-40">
            <ArrowUturnLeftIcon className="size-3.5" />
          </button>
          <button type="button" onClick={redo} disabled={!future.length} title="Redo" className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1.5 disabled:opacity-40">
            <ArrowUturnRightIcon className="size-3.5" />
          </button>
          <button type="button" onClick={onValidate} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1 font-medium hover:border-[#0095D4]">
            Validate
          </button>
          <button type="button" onClick={onTest} className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1 font-medium hover:border-[#0095D4]">
            <PlayIcon className="size-3.5 text-[#0095D4]" /> Test
          </button>
          {canEdit && (
            <button type="button" onClick={onSave} disabled={saving} className="rounded border border-[#0095D4] text-[#0095D4] px-2.5 py-1 font-semibold hover:bg-[#00BFFF]/10 disabled:opacity-50">
              {saving ? 'Saving...' : 'Save'}
            </button>
          )}
          {canPublish && (
            <button type="button" onClick={onPublish} className="inline-flex items-center gap-1 rounded bg-[#0095D4] hover:bg-[#0082ba] px-3 py-1 font-semibold text-white">
              <RocketLaunchIcon className="size-3.5" /> Publish
            </button>
          )}
        </div>
      </div>

      {/* 3-Panel Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr_280px] min-h-[500px]">
        {/* Left: Node Palette */}
        <aside className="border-b lg:border-b-0 lg:border-r border-[#E7ECF2] dark:border-white/10 p-3 space-y-2.5 max-h-[520px] overflow-y-auto bg-[#F7F9FC]/60 dark:bg-[#0B1220]/40">
          <input
            type="text"
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
            placeholder="Search nodes..."
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs focus:outline-none"
          />
          {(['trigger', 'ai', 'condition', 'action', 'integration', 'utility'] as WorkflowNodeCategory[]).map((cat) => {
            const items = filteredCatalog.filter((n) => n.category === cat)
            if (!items.length) return null
            return (
              <div key={cat} className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                  {CATEGORY_META[cat].label}
                </p>
                {items.map((entry) => (
                  <button
                    key={entry.nodeType}
                    type="button"
                    draggable={canEdit}
                    onDragStart={(e) => e.dataTransfer.setData('application/flowpilot-node', JSON.stringify(entry))}
                    onClick={() => addNodeAt(entry, 80 + graph.nodes.length * 40, 80 + (graph.nodes.length % 3) * 85)}
                    className={`w-full text-left rounded-md border border-[#E7ECF2] dark:border-white/10 border-l-4 ${CATEGORY_META[cat].color} bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-[11px] hover:border-[#0095D4] transition`}
                  >
                    <p className="font-medium text-[#172033] dark:text-slate-100 truncate">{entry.label}</p>
                  </button>
                ))}
              </div>
            )
          })}
        </aside>

        {/* Center: Interactive Canvas */}
        <div
          ref={canvasRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const raw = e.dataTransfer.getData('application/flowpilot-node')
            if (!raw || !canvasRef.current) return
            const entry = JSON.parse(raw) as NodeCatalogEntry
            const rect = canvasRef.current.getBoundingClientRect()
            addNodeAt(entry, (e.clientX - rect.left - pan.x) / zoom - 90, (e.clientY - rect.top - pan.y) / zoom - 30)
          }}
          onMouseMove={(e) => {
            if (!draggingRef.current) return
            const d = draggingRef.current
            const nx = Math.max(10, d.origX + (e.clientX - d.startX) / zoom)
            const ny = Math.max(10, d.origY + (e.clientY - d.startY) / zoom)
            onChange({
              ...graph,
              nodes: graph.nodes.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)),
            })
          }}
          onMouseUp={() => {
            draggingRef.current = null
          }}
          className="relative min-h-[420px] overflow-hidden bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:18px_18px] bg-[#F7F9FC] dark:bg-[#0B1220]"
        >
          {/* Zoom & Pan Controls */}
          <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1 text-[11px] shadow-xs">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} className="p-1 hover:bg-slate-100 dark:hover:bg-white/10 rounded">
              <MagnifyingGlassMinusIcon className="size-3.5" />
            </button>
            <span className="px-1 font-medium">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} className="p-1 hover:bg-slate-100 dark:hover:bg-white/10 rounded">
              <MagnifyingGlassPlusIcon className="size-3.5" />
            </button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }} className="px-1.5 py-0.5 text-[10px] text-[#718096] hover:text-[#172033]">
              Reset
            </button>
          </div>

          {connectFromId && (
            <div className="absolute left-3 top-3 z-20 rounded-md bg-[#0095D4] px-2.5 py-1 text-[11px] font-medium text-white shadow">
              Click target node input port to connect (or click canvas to cancel)
            </div>
          )}

          {/* Transform Layer */}
          <div
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }}
            className="relative w-full h-full min-h-[480px]"
          >
            {/* SVG Edges */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              {graph.edges.map((edge) => {
                const s = graph.nodes.find((n) => n.id === edge.source)
                const t = graph.nodes.find((n) => n.id === edge.target)
                if (!s || !t) return null
                const x1 = s.x + 196
                const y1 = s.y + 34
                const x2 = t.x
                const y2 = t.y + 34
                const cx = (x1 + x2) / 2
                return (
                  <path
                    key={edge.id}
                    d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#0095D4"
                    strokeWidth={2}
                  />
                )
              })}
            </svg>

            {/* Nodes */}
            {graph.nodes.map((node) => {
              const meta = CATEGORY_META[node.data.category] || CATEGORY_META.utility
              const isSelected = node.id === selectedNodeId
              return (
                <div
                  key={node.id}
                  style={{ left: node.x, top: node.y, width: 196 }}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    setSelectedNodeId(node.id)
                    if (canEdit) {
                      draggingRef.current = { id: node.id, startX: e.clientX, startY: e.clientY, origX: node.x, origY: node.y }
                    }
                  }}
                  className={`absolute select-none rounded-lg border border-l-4 ${meta.color} bg-white dark:bg-[#101A2B] p-2.5 shadow-xs cursor-move transition ${
                    isSelected ? 'border-[#0095D4] ring-2 ring-[#00BFFF]/25' : 'border-[#E7ECF2] dark:border-white/10'
                  }`}
                >
                  {/* Input Port */}
                  <button
                    type="button"
                    title="Connect input"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (connectFromId && connectFromId !== node.id) {
                        const exists = graph.edges.some((ed) => ed.source === connectFromId && ed.target === node.id)
                        if (!exists) {
                          commitGraph({
                            ...graph,
                            edges: [...graph.edges, { id: `e_${connectFromId}_${node.id}`, source: connectFromId, target: node.id }],
                          })
                        }
                        setConnectFromId(null)
                      }
                    }}
                    className="absolute -left-2 top-1/2 -translate-y-1/2 size-3.5 rounded-full border-2 border-[#0095D4] bg-white dark:bg-[#0B1220]"
                  />

                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${meta.badge}`}>
                      {node.data.category}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          commitGraph({
                            nodes: graph.nodes.filter((n) => n.id !== node.id),
                            edges: graph.edges.filter((ed) => ed.source !== node.id && ed.target !== node.id),
                          })
                          if (selectedNodeId === node.id) setSelectedNodeId(null)
                        }}
                        className="text-[#718096] hover:text-rose-600"
                        title="Remove node"
                      >
                        <TrashIcon className="size-3" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#172033] dark:text-white truncate">{node.data.label}</p>
                  <p className="text-[10px] text-[#718096] truncate">{node.data.description}</p>

                  {/* Output Port */}
                  <button
                    type="button"
                    title="Connect output"
                    onClick={(e) => {
                      e.stopPropagation()
                      setConnectFromId(connectFromId === node.id ? null : node.id)
                    }}
                    className={`absolute -right-2 top-1/2 -translate-y-1/2 size-3.5 rounded-full border-2 border-[#0095D4] ${
                      connectFromId === node.id ? 'bg-[#00BFFF]' : 'bg-white dark:bg-[#0B1220]'
                    }`}
                  />
                </div>
              )
            })}
          </div>

          {/* Minimap */}
          <div className="hidden sm:block absolute right-3 bottom-3 w-32 h-20 rounded border border-[#E7ECF2] dark:border-white/10 bg-white/90 dark:bg-[#101A2B]/90 p-1 pointer-events-none">
            <div className="relative w-full h-full">
              {graph.nodes.map((n) => (
                <div
                  key={n.id}
                  style={{ left: `${Math.min(85, Math.max(0, n.x / 12))}%`, top: `${Math.min(80, Math.max(0, n.y / 6))}%` }}
                  className="absolute w-3 h-1.5 rounded-xs bg-[#0095D4]"
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right: Node Configuration Panel */}
        <aside className="border-t lg:border-t-0 lg:border-l border-[#E7ECF2] dark:border-white/10 p-3.5 space-y-3 bg-white dark:bg-[#101A2B] text-xs max-h-[520px] overflow-y-auto">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#718096]">Node Configuration</h3>
          {!selectedNode ? (
            <p className="text-[11px] text-[#718096]">Select a node on the canvas to configure inputs, retries, and timeouts.</p>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#718096] mb-1">Label</label>
                <input
                  type="text"
                  value={selectedNode.data.label}
                  disabled={!canEdit}
                  onChange={(e) =>
                    onChange({
                      ...graph,
                      nodes: graph.nodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n
                      ),
                    })
                  }
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>

              {Object.entries(selectedNode.data.config || {}).map(([k, v]) => (
                <div key={k}>
                  <label className="block text-[11px] font-medium text-[#718096] mb-1 capitalize">{k.replace(/_/g, ' ')}</label>
                  <input
                    type="text"
                    value={String(v)}
                    disabled={!canEdit}
                    onChange={(e) =>
                      onChange({
                        ...graph,
                        nodes: graph.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, data: { ...n.data, config: { ...n.data.config, [k]: e.target.value } } }
                            : n
                        ),
                      })
                    }
                    className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                  />
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#718096] mb-1">Retries</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={selectedNode.data.retryCount ?? 3}
                    disabled={!canEdit}
                    onChange={(e) =>
                      onChange({
                        ...graph,
                        nodes: graph.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, data: { ...n.data, retryCount: Number(e.target.value) } } : n
                        ),
                      })
                    }
                    className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#718096] mb-1">Timeout (s)</label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={selectedNode.data.timeoutSec ?? 60}
                    disabled={!canEdit}
                    onChange={(e) =>
                      onChange({
                        ...graph,
                        nodes: graph.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, data: { ...n.data, timeoutSec: Number(e.target.value) } } : n
                        ),
                      })
                    }
                    className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#718096] mb-1">Error Handling</label>
                <select
                  value={selectedNode.data.errorHandling || 'RETRY'}
                  disabled={!canEdit}
                  onChange={(e) =>
                    onChange({
                      ...graph,
                      nodes: graph.nodes.map((n) =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, errorHandling: e.target.value as 'FAIL' | 'CONTINUE' | 'RETRY' } }
                          : n
                      ),
                    })
                  }
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1.5"
                >
                  <option value="RETRY">Retry with backoff</option>
                  <option value="FAIL">Fail &amp; alert</option>
                  <option value="CONTINUE">Continue to fallback</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#718096] mb-1">Output Mapping</label>
                <input
                  type="text"
                  value={selectedNode.data.outputMapping || ''}
                  placeholder="e.g. $.result.status"
                  disabled={!canEdit}
                  onChange={(e) =>
                    onChange({
                      ...graph,
                      nodes: graph.nodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, data: { ...n.data, outputMapping: e.target.value } } : n
                      ),
                    })
                  }
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>

              <div className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 text-[11px] text-[#718096]">
                <p className="font-semibold text-[#172033] dark:text-slate-200 mb-0.5">Documentation</p>
                <p>{selectedNode.data.description}</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
