import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Search, Trash2, Upload } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceKnowledgePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [kbForm, setKbForm] = useState({ name: '', description: '' })
  const [selectedKbId, setSelectedKbId] = useState<string>('')
  const [search, setSearch] = useState('')
  const [docForm, setDocForm] = useState({ title: '', source_type: 'FAQ', content: '' })
  const [attachAgentId, setAttachAgentId] = useState('')

  const kbsQ = useQuery({ queryKey: ['voice-kbs'], queryFn: () => voiceApi.listKnowledgeBases() })
  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => voiceApi.listAgents() })

  const kbs = kbsQ.data?.items || []
  const activeKbId = selectedKbId || kbs[0]?.id || ''

  const docsQ = useQuery({
    queryKey: ['voice-kb-docs', activeKbId, search],
    queryFn: () => voiceApi.listKbDocs(activeKbId, search),
    enabled: Boolean(activeKbId),
  })

  const createKbMut = useMutation({
    mutationFn: () => voiceApi.createKnowledgeBase(kbForm),
    onSuccess: (res: any) => {
      toast.ok('Knowledge base created')
      setKbForm({ name: '', description: '' })
      setSelectedKbId(res.id)
      void qc.invalidateQueries({ queryKey: ['voice-kbs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addDocMut = useMutation({
    mutationFn: () => voiceApi.addKbDoc(activeKbId, docForm),
    onSuccess: () => {
      toast.ok('Document indexed')
      setDocForm({ title: '', source_type: 'FAQ', content: '' })
      void qc.invalidateQueries({ queryKey: ['voice-kb-docs', activeKbId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const uploadMut = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return voiceApi.uploadKbDoc(activeKbId, fd)
    },
    onSuccess: () => {
      toast.ok('File extracted and indexed')
      void qc.invalidateQueries({ queryKey: ['voice-kb-docs', activeKbId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delDocMut = useMutation({
    mutationFn: (docId: string) => voiceApi.deleteKbDoc(activeKbId, docId),
    onSuccess: () => {
      toast.ok('Document removed')
      void qc.invalidateQueries({ queryKey: ['voice-kb-docs', activeKbId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const attachMut = useMutation({
    mutationFn: () => voiceApi.attachAgentKnowledge(attachAgentId, [activeKbId]),
    onSuccess: () => toast.ok('Knowledge base attached to agent'),
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Knowledge Base</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Upload PDF, DOCX, or TXT files, index FAQs, search extracted content, and attach knowledge to voice agents.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createKbMut.mutate()
            }}
            className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <BookOpen className="size-4 text-[#00BFFF]" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">New Knowledge Base</h2>
            </div>
            <input
              placeholder="Knowledge base name"
              value={kbForm.name}
              onChange={(e) => setKbForm({ ...kbForm, name: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              placeholder="Description"
              value={kbForm.description}
              onChange={(e) => setKbForm({ ...kbForm, description: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white py-2 font-semibold">
              Create Knowledge Base
            </button>
          </form>

          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2">
            <h3 className="text-xs font-semibold text-[#172033] dark:text-white">Collections ({kbs.length})</h3>
            {kbs.map((kb: any) => (
              <button
                key={kb.id}
                type="button"
                onClick={() => setSelectedKbId(kb.id)}
                className={`w-full text-left rounded-lg border px-3 py-2 transition ${
                  activeKbId === kb.id
                    ? 'border-[#00BFFF] bg-sky-50/70 dark:bg-sky-500/10 font-semibold'
                    : 'border-[#E7ECF2] dark:border-white/10'
                }`}
              >
                <p className="text-[#172033] dark:text-white">{kb.name}</p>
                <p className="text-[10px] text-[#718096]">{kb.description || 'Voice grounding collection'}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4">
          {!activeKbId ? (
            <VoiceEmptyState title="Select or create a knowledge base" description="Create a collection on the left to upload PDF, DOCX, or TXT files." />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <Search className="size-3.5 text-[#718096]" />
                  <input
                    placeholder="Search indexed documents..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                  />
                </div>
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                  <Upload className="size-3.5" />
                  Upload PDF / DOCX / TXT
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) uploadMut.mutate(f)
                      e.currentTarget.value = ''
                    }}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#F7F9FC] dark:bg-white/5 p-3">
                <select
                  value={attachAgentId}
                  onChange={(e) => setAttachAgentId(e.target.value)}
                  className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="">Attach this knowledge base to a voice agent...</option>
                  {(agentsQ.data?.items || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!attachAgentId || attachMut.isPending}
                  onClick={() => attachMut.mutate()}
                  className="rounded-lg bg-[#172033] dark:bg-[#00BFFF] text-white dark:text-[#0B1220] px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Attach to Agent
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addDocMut.mutate()
                }}
                className="space-y-2 border-t border-[#E7ECF2] dark:border-white/10 pt-3"
              >
                <div className="grid grid-cols-3 gap-2">
                  <input
                    placeholder="FAQ / Snippet Title"
                    value={docForm.title}
                    onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                    className="col-span-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                    required
                  />
                  <select
                    value={docForm.source_type}
                    onChange={(e) => setDocForm({ ...docForm, source_type: e.target.value })}
                    className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
                  >
                    <option value="FAQ">FAQ</option>
                    <option value="TEXT">Business Info</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  placeholder="Knowledge content..."
                  value={docForm.content}
                  onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
                  className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                  required
                />
                <button type="submit" className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-semibold">
                  Add Text Entry
                </button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(docsQ.data?.items || []).map((doc: any) => (
                  <div
                    key={doc.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-[#172033] dark:text-white">{doc.title}</p>
                        <VoiceStatusBadge status={doc.status} />
                      </div>
                      <p className="text-[11px] text-[#718096] mt-1 line-clamp-2">{doc.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => delDocMut.mutate(doc.id)}
                      className="text-rose-500 p-1"
                      aria-label="Delete document"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
