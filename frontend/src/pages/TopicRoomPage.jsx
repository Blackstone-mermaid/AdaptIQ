import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { topicsAPI, tutorAPI, roomsAPI } from '../services/api'
import {
  Upload, FileText, Trash2, CheckCircle, Rocket,
  MessageCircle, Send, Loader2,
  Brain, Clock, Target, RefreshCw, Award, AlertCircle, BookOpen,
  Save, Wand2, Timer, X, Flag, Info, BookMarked, Blocks,
  Microscope, Scale, Sigma, Lightbulb, BarChart3, AlertTriangle,
  Mic, ClipboardList, Zap, Network, Compass, Sparkles, TrendingUp,
} from 'lucide-react'
import { Badge, Button, Card, PageHeader, ProgressRing, PageSkeleton, EmptyState } from '../components/ui'
import { AiSpark, EmptyLearn, subjectPalette } from '../components/illustrations'
import MarkdownMath from '../components/MarkdownMath'
import toast from 'react-hot-toast'

const input = {
  width:'100%', padding:'0.65rem 0.9rem', borderRadius:12,
  border:'1.5px solid var(--border)', fontSize:'0.88rem',
  fontFamily:'Source Sans 3,sans-serif', outline:'none', boxSizing:'border-box',
  background:'var(--bg)', color:'var(--text)',
}
const sel = {
  width:'100%', padding:'0.6rem 0.8rem', borderRadius:12,
  border:'1.5px solid var(--border)', fontSize:'0.85rem',
  fontFamily:'Source Sans 3,sans-serif', background:'var(--bg)', color:'var(--text)',
}

// NOTE_SECTIONS order defined in backend/ai/grok_engine.py
const SECTION_ORDER = [
  'introduction','concept','definitions','subtopics','detailed','comparison',
  'formulas','examples','advantages','misconceptions','exam_points','interview',
  'key_takeaways','cheatsheet','summary',
  'intermediate','advanced','mindmap','mistakes',
]
const SECTION_ICONS = {
  introduction: Info, concept: BookOpen, definitions: BookMarked, subtopics: Blocks,
  detailed: Microscope, comparison: Scale, formulas: Sigma, examples: Lightbulb,
  advantages: BarChart3, misconceptions: AlertTriangle, exam_points: Target,
  interview: Mic, key_takeaways: ClipboardList, cheatsheet: Zap, summary: Flag,
  intermediate: Brain, advanced: Rocket, mindmap: Network, mistakes: AlertTriangle,
}
const QTYPE_LABEL = {
  mcq:'MCQ', truefalse:'True/False', assertion_reason:'Assertion-Reason',
  fillup:'Fill-up', subjective:'Short Answer', long_answer:'Long Answer',
  case:'Case-Based', scenario:'Scenario', application:'Application',
  coding:'Coding', interview:'Interview', conceptual:'Conceptual',
}
const AUTO_TYPES = new Set(['mcq','truefalse','assertion_reason'])
const MODES = [
  { key:'teacher', label:'Teacher' },
  { key:'practice', label:'Practice' },
  { key:'socratic', label:'Socratic' },
  { key:'revision', label:'Revision' },
  { key:'doubt', label:'Ask Doubt' },
  { key:'examples', label:'Examples' },
  { key:'hint', label:'Hint' },
  { key:'mock_interview', label:'Mock Interview' },
  { key:'next', label:'What Next?' },
]
const ACCEPT = '.pdf,.docx,.pptx,.txt,.md'

function normalizeTab(raw) {
  if (!raw) return 'notes'
  if (raw === 'test') return 'quiz'
  if (raw === 'tutor') return 'explain'
  if (['overview','notes','explain','quiz','progress'].includes(raw)) return raw
  return 'notes'
}

export default function TopicRoomPage() {
  const { topicId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [topic, setTopic] = useState(null)
  const [roomTopics, setRoomTopics] = useState([])
  const [plan, setPlan] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTabState] = useState(() => normalizeTab(searchParams.get('tab')))
  const [activeSection, setActiveSection] = useState(null)
  const [generatingNotes, setGeneratingNotes] = useState(false)
  const [revised, setRevised] = useState(false)
  const fileRef = useRef(null)

  const setTab = (next) => {
    setTabState(next)
    setSearchParams({ tab: next }, { replace: true })
  }

  useEffect(() => {
    const t = normalizeTab(searchParams.get('tab'))
    if (searchParams.get('tab')) setTabState(t)
  }, [searchParams])

  const load = () => {
    Promise.all([
      topicsAPI.get(topicId),
      topicsAPI.revisionPlan(topicId).catch(() => ({ data: null })),
      topicsAPI.attempts(topicId, 10).catch(() => ({ data: { attempts: [] } })),
    ])
      .then(([t, p, att]) => {
        setTopic(t.data)
        setPlan(p.data)
        setAttempts(att.data?.attempts || (Array.isArray(att.data) ? att.data : []))
        if (t.data?.study_room_id) {
          roomsAPI.get(t.data.study_room_id)
            .then(r => setRoomTopics(r.data?.topics || []))
            .catch(() => {})
        }
        if (t.data?.content?.length) {
          const firstSec = [...t.data.content].sort(
            (a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section)
          )[0]
          if (firstSec) setActiveSection(prev => prev || firstSec.section)
        }
        try {
          localStorage.setItem('adaptIQ:lastContext', JSON.stringify({
            roomId: t.data.study_room_id, roomName: t.data.room_name || t.data.subject || 'Study room',
            topicId, topicName: t.data.name, at: Date.now(),
          }))
        } catch {}
      })
      .catch(() => { toast.error('Topic not found'); navigate('/rooms') })
      .finally(() => setLoading(false))
  }
  useEffect(() => { setLoading(true); setMsgs([]); load() }, [topicId])

  // ---------- notes ----------
  const generateNotes = async () => {
    setGeneratingNotes(true)
    try {
      await topicsAPI.generateNotes(topicId)
      toast.success('Study notes generated! Review, modify if needed, then Save.')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Note generation failed')
    } finally { setGeneratingNotes(false) }
  }

  const markRevised = async () => {
    try {
      await topicsAPI.logEvent(topicId, { event_type: 'mark_revised', payload: { via: 'notes_page' } })
      setRevised(true)
      toast.success('Marked as revised — learner memory updated')
      load()
    } catch { toast.error('Failed to log revision') }
  }

  const jumpToSection = (sectionKey) => {
    setTab('notes')
    setActiveSection(sectionKey)
    requestAnimationFrame(() => {
      const el = document.getElementById(`note-sec-${sectionKey}`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  // modify-notes state
  const [modifyOpen, setModifyOpen] = useState(false)
  const [modifyText, setModifyText] = useState('')
  const [modifying, setModifying] = useState(false)

  const runModify = async (instruction) => {
    const inst = (instruction ?? modifyText).trim()
    if (!inst) return toast.error('Describe what to change')
    setModifying(true)
    try {
      await topicsAPI.modifyNotes(topicId, inst)
      toast.success('Notes updated (draft). Click Save Notes to keep them.')
      setModifyText(''); setModifyOpen(false)
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Modification failed')
    } finally { setModifying(false) }
  }

  const saveNotes = async () => {
    try {
      const r = await topicsAPI.saveNotes(topicId)
      toast.success(r.data?.message || 'Your study notes have been saved successfully!')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Save failed')
    }
  }

  // ---------- resources ----------
  const [uploading, setUploading] = useState(false)
  const [uploadResults, setUploadResults] = useState(null)

  const upload = async (e) => {
    const list = Array.from(e.target.files || [])
    if (!list.length) return
    setUploading(true); setUploadResults(null)
    try {
      const r = await topicsAPI.uploadBatch(topicId, list)
      setUploadResults(r.data?.results || [])
      const ok = r.data?.indexed ?? 0
      if (ok) toast.success(`${ok} file${ok>1?'s':''} indexed`)
      load()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Upload failed')
    } finally { setUploading(false); e.target.value = '' }
  }

  const delResource = async (rid) => {
    if (!window.confirm('Delete this resource?')) return
    await topicsAPI.deleteResource(topicId, rid).catch(() => toast.error('Delete failed'))
    load()
  }

  // ---------- assessment ----------
  const [assess, setAssess] = useState({ phase: 'idle', questions: [], answers: {}, result: null, count: 8, difficulty: 'adaptive', types: null, timeLimit: 0, loading: false, startedAt: null, clientToken: null, timeLeft: 0 })
  const timerRef = useRef(null)

  const startAssessment = async () => {
    setAssess(a => ({ ...a, loading: true, phase: 'loading' }))
    try {
      const r = await topicsAPI.createAssessment(topicId, {
        count: assess.count, difficulty: assess.difficulty, types: assess.types,
      })
      const token = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random())
      setAssess(a => ({
        ...a, loading: false, phase: 'taking', questions: r.data.questions,
        answers: {}, result: null, startedAt: Date.now(), clientToken: token,
        timeLeft: assess.timeLimit ? assess.timeLimit * 60 : 0,
      }))
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Assessment generation failed')
      setAssess(a => ({ ...a, loading: false, phase: 'idle' }))
    }
  }

  useEffect(() => {
    if (assess.phase !== 'taking' || !assess.timeLeft) return
    timerRef.current = setInterval(() => {
      setAssess(a => {
        if (a.timeLeft <= 1) { clearInterval(timerRef.current); submitAssessmentRef.current?.(); return { ...a, timeLeft: 0 } }
        return { ...a, timeLeft: a.timeLeft - 1 }
      })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [assess.phase, assess.timeLeft === 0])

  const setAnswer = (i, field, value) =>
    setAssess(a => ({ ...a, answers: { ...a.answers, [i]: { ...a.answers[i], [field]: value, t0: a.answers[i]?.t0 ?? Date.now() } } }))

  const submitAssessment = async () => {
    if (timerRef.current) clearInterval(timerRef.current)
    const answers = assess.questions.map((q, i) => {
      const a = assess.answers[i] || {}
      const t0 = a.t0 || assess.startedAt || Date.now()
      return {
        question_index: i,
        selected: a.selected ?? null,
        text_answer: a.text_answer || null,
        time_taken: a.time_taken ?? Math.max(1, (Date.now() - t0) / 1000),
      }
    })
    try {
      const r = await topicsAPI.submitAssessment(topicId, {
        questions: assess.questions, answers,
        client_token: assess.clientToken,
        test_started_at: assess.startedAt ? new Date(assess.startedAt).toISOString() : null,
      })
      setAssess(a => ({ ...a, phase: 'done', result: r.data }))
      load()
      toast.success(`Assessment complete — ${r.data.accuracy ?? r.data.ai_score ?? '—'}%`)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Submission failed')
    }
  }
  const submitAssessmentRef = useRef(submitAssessment)
  submitAssessmentRef.current = submitAssessment

  // ---------- tutor / AI explanation ----------
  const [msgs, setMsgs] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatMode, setChatMode] = useState('teacher')
  const [sending, setSending] = useState(false)
  const chatEnd = useRef(null)

  useEffect(() => {
    if (tab === 'explain' && msgs.length === 0) {
      tutorAPI.history(topicId).then(r => setMsgs(r.data.messages || [])).catch(() => {})
    }
  }, [tab, topicId])
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs])

  const sendChat = async (presetText, modeOverride) => {
    const text = (presetText ?? chatInput).trim()
    const modeToUse = modeOverride || chatMode
    if (!text || sending) return
    if (!presetText) setChatInput('')
    setMsgs(m => [...m, { role: 'user', content: text, _local: true }])
    setSending(true)
    try {
      const r = await tutorAPI.chat(topicId, { message: text, mode: modeToUse })
      setMsgs(m => [...m, { role: 'assistant', content: r.data.reply }])
    } catch (e) {
      setMsgs(m => [...m, { role: 'assistant', content: `Error: ${e.response?.data?.detail || 'Tutor unavailable'}` }])
    } finally { setSending(false) }
  }

  if (loading) return <PageSkeleton cards={3}/>
  if (!topic) return null

  const mastery = topic.mastery || {}
  const masteryScore = Math.round(mastery.score || 0)
  const pal = subjectPalette(topic.subject || topic.room_name || '')
  const sections = [...(topic.content || [])].sort(
    (a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section)
  )
  const notesLocked = !topic.notes_saved

  const TABS = [
    { key: 'overview', label: 'Overview', icon: Compass },
    { key: 'notes', label: 'Study Notes', icon: BookOpen },
    { key: 'explain', label: 'AI Explanation', icon: MessageCircle },
    { key: 'quiz', label: 'Practice Quiz', icon: Rocket },
    { key: 'progress', label: 'Learning Progress', icon: TrendingUp },
  ]

  return (
    <div>
      <PageHeader
        icon={BookOpen}
        breadcrumbs={[
          { label: 'Study Rooms', to: '/rooms' },
          { label: topic.room_name || topic.subject || 'Subject Room', to: `/rooms/${topic.study_room_id}` },
          { label: topic.name },
        ]}
        title={topic.name}
        subtitle={topic.description || 'Topic workspace with AI study notes, guided explanations, materials, and adaptive practice.'}
        actions={
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
            {topic.notes_saved ? (
              <Badge tone="success"><CheckCircle size={11}/> Notes v{topic.notes_version}</Badge>
            ) : sections.length > 0 ? (
              <Badge tone="warning">Draft unsaved</Badge>
            ) : null}
            <Button size="sm" onClick={() => setTab('quiz')}>
              <Rocket size={14}/> Practice Quiz
            </Button>
          </div>
        }
      />

      {/* Three-section workspace */}
      <div className="workspace">
        {/* LEFT: Topic Navigation */}
        <aside className="soft-card" style={{ padding:'1.1rem', position:'sticky', top:16 }}>
          <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-faint)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:10 }}>
            Workspace
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:4, marginBottom:16 }}>
            {TABS.map(t => {
              const active = tab === t.key
              return (
                <button key={t.key} onClick={() => setTab(t.key)} style={{
                  display:'flex', alignItems:'center', gap:9, padding:'8px 10px', borderRadius:12,
                  border:'none', cursor:'pointer', textAlign:'left', width:'100%',
                  fontFamily:"'Sora', sans-serif", fontSize:'0.83rem', fontWeight: active ? 700 : 550,
                  background: active ? 'var(--lavender)' : 'transparent',
                  color: active ? 'var(--primary)' : 'var(--text-soft)',
                }}>
                  <t.icon size={15}/> {t.label}
                </button>
              )
            })}
          </div>

          {sections.length > 0 && (
            <>
              <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-faint)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:8, paddingTop:10, borderTop:'1px solid var(--border)' }}>
                Document Outline
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:2, maxHeight:230, overflowY:'auto', marginBottom:14 }}>
                {sections.map(s => {
                  const I = SECTION_ICONS[s.section] || FileText
                  const isCurrent = activeSection === s.section && tab === 'notes'
                  return (
                    <button key={s.id} onClick={() => jumpToSection(s.section)}
                      style={{
                        display:'flex', alignItems:'center', gap:7, padding:'6px 8px', borderRadius:9,
                        border:'none', background: isCurrent ? 'var(--surface-alt)' : 'transparent', cursor:'pointer', textAlign:'left',
                        fontSize:'0.78rem', color: isCurrent ? 'var(--primary)' : 'var(--text-muted)',
                        fontWeight: isCurrent ? 650 : 500,
                      }}>
                      <I size={13} style={{ flexShrink:0 }}/>
                      <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{s.title || s.section}</span>
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {roomTopics.length > 0 && (
            <>
              <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-faint)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:8, paddingTop:10, borderTop:'1px solid var(--border)' }}>
                Topics in Room
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                {roomTopics.map(rt => {
                  const current = String(rt.id) === String(topicId)
                  return (
                    <button key={rt.id} onClick={() => navigate(`/topics/${rt.id}`)} style={{
                      display:'flex', alignItems:'center', justifyContent:'space-between', gap:6,
                      padding:'7px 9px', borderRadius:10, border:'none', cursor:'pointer', textAlign:'left',
                      background: current ? 'var(--surface-alt)' : 'transparent',
                      color: current ? 'var(--primary)' : 'var(--text-soft)',
                      fontSize:'0.79rem', fontWeight: current ? 700 : 500,
                    }}>
                      <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{rt.name}</span>
                      <span style={{ fontSize:'0.7rem', color:'var(--text-faint)', flexShrink:0 }}>{Math.round(rt.mastery_score || 0)}%</span>
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </aside>

        {/* CENTER: Tabbed Content */}
        <div style={{ minWidth:0 }}>
          <div className="tab-bar" style={{ marginBottom:14 }}>
            {TABS.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} className={`tab-pill${tab === t.key ? ' active' : ''}`}>
                <t.icon size={15}/> {t.label}
              </button>
            ))}
          </div>

          {/* ============ OVERVIEW TAB ============ */}
          {tab === 'overview' && (
            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
              <Card style={{ background:'linear-gradient(125deg, var(--lavender), var(--info-tint))' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, flexWrap:'wrap' }}>
                  <div>
                    <Badge tone="lavender" style={{ marginBottom:8 }}>{topic.subject || 'Topic Workspace'}</Badge>
                    <h2 style={{ margin:'0 0 6px', fontSize:'1.18rem' }}>{topic.name}</h2>
                    <p style={{ margin:0, fontSize:'0.86rem', color:'var(--text-soft)', lineHeight:1.55 }}>
                      {topic.description || 'Upload lecture materials, review AI study notes, ask the AI tutor for explanations, and test yourself.'}
                    </p>
                  </div>
                  <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                    <Button size="sm" onClick={() => setTab('notes')}><BookOpen size={14}/> Open Notes</Button>
                    <Button size="sm" variant="secondary" onClick={() => setTab('explain')}><Sparkles size={14}/> AI Explanation</Button>
                  </div>
                </div>
              </Card>

              {/* Study Materials Uploader & List */}
              <Card>
                <input ref={fileRef} type="file" multiple accept={ACCEPT} style={{display:'none'}} onChange={upload}/>
                <div style={{ display:'flex', alignItems:'center', gap:14, flexWrap:'wrap', marginBottom: (topic.resources?.length || uploadResults || uploading) ? 14 : 0 }}>
                  <div style={{ width:44, height:44, borderRadius:14, background:'var(--info-tint)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                    <Upload size={20} color="var(--info-deep, #2E6FA8)"/>
                  </div>
                  <div style={{ flex:1, minWidth:200 }}>
                    <h3 style={{ margin:0, fontSize:'0.98rem' }}>Study Materials ({topic.resources?.length || 0})</h3>
                    <p style={{ color:'var(--text-muted)', fontSize:'0.79rem', margin:'2px 0 0' }}>
                      PDF, DOCX, PPTX, TXT or MD (up to 10 files, 15 MB each). Extracted text grounds AI notes, explanations & tests.
                    </p>
                  </div>
                  <Button variant="soft" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    {uploading ? <Loader2 size={14} className="spin"/> : <Upload size={14}/>} {uploading ? 'Processing…' : 'Upload Files'}
                  </Button>
                </div>

                {uploading && (
                  <div style={{ textAlign:'center', padding:'1rem', background:'var(--surface-alt)', borderRadius:14, marginBottom:10 }}>
                    <Loader2 size={20} className="spin" color="var(--primary)"/>
                    <p style={{ color:'var(--text-muted)', fontSize:'0.82rem', margin:'6px 0 0' }}>Extracting text from your documents…</p>
                  </div>
                )}

                {uploadResults && (
                  <div style={{ marginBottom:10, padding:'10px 12px', background:'var(--surface-alt)', borderRadius:14 }}>
                    <b style={{ color:'var(--text)', fontSize:'0.82rem', display:'block', marginBottom:6 }}>Upload results</b>
                    {uploadResults.map((r, i) => (
                      <div key={i} style={{ display:'flex', alignItems:'center', gap:8, fontSize:'0.8rem', padding:'3px 0', color: r.status==='indexed' ? 'var(--success-deep)' : 'var(--error)' }}>
                        {r.status==='indexed' ? <CheckCircle size={13}/> : <AlertCircle size={13}/>}
                        <span style={{ flex:1 }}>{r.filename}</span>
                        <span style={{ color:'var(--text-muted)' }}>{r.status==='indexed' ? `${(r.chars/1000).toFixed(1)}k chars` : r.error}</span>
                      </div>
                    ))}
                    <button onClick={() => setUploadResults(null)} style={{ background:'none', border:'none', color:'var(--text-faint)', cursor:'pointer', fontSize:'0.75rem', marginTop:4 }}>Dismiss</button>
                  </div>
                )}

                {(topic.resources || []).length === 0 && !uploading ? (
                  <p style={{ color:'var(--text-faint)', fontSize:'0.82rem', margin:'10px 0 0' }}>No materials uploaded yet — upload slides or notes, or generate AI notes directly.</p>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    {(topic.resources || []).map(r => (
                      <div key={r.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                        <FileText size={16} color="var(--primary)"/>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ color:'var(--text)', fontSize:'0.85rem', fontWeight:600, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.filename}</div>
                          <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>{r.file_type?.toUpperCase()} · {(r.chars/1000).toFixed(1)}k chars</div>
                        </div>
                        <button onClick={() => delResource(r.id)} aria-label="Delete resource" style={{ background:'none', border:'none', color:'var(--icon-muted)', cursor:'pointer', padding:6 }}>
                          <Trash2 size={14}/>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ============ STUDY NOTES TAB ============ */}
          {tab === 'notes' && (
            <div>
              {topic.status === 'processing' && (
                <Card style={{ textAlign:'center', padding:'2.5rem' }}>
                  <EmptyLearn width={140} height={105}/>
                  <p style={{ color:'var(--text-muted)', marginTop:10 }}>AI is generating your study notes… this can take a minute.</p>
                </Card>
              )}

              {sections.length === 0 && topic.status !== 'processing' && (
                <EmptyState
                  illustration={<EmptyLearn/>}
                  title="No study notes yet"
                  message={topic.resources?.length
                    ? `${topic.resources.length} material${topic.resources.length>1?'s':''} indexed. Generate comprehensive AI study notes with explanations, formulas, examples, and exam points.`
                    : 'Upload materials in Overview or generate AI study notes directly from your topic description.'}
                  action={
                    <div style={{ display:'flex', gap:10, flexWrap:'wrap', justifyContent:'center' }}>
                      <Button onClick={generateNotes} disabled={generatingNotes}>
                        {generatingNotes ? <Loader2 size={15} className="spin"/> : <Brain size={15}/>} Generate Study Notes
                      </Button>
                      <Button variant="secondary" onClick={() => setTab('overview')}>Upload Materials</Button>
                    </div>
                  }
                />
              )}

              {sections.length > 0 && (
                <>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12, flexWrap:'wrap', gap:10 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                      <Badge tone="info">{sections.length} sections</Badge>
                      <span style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>
                        {topic.notes_saved ? `Saved v${topic.notes_version}` : 'Unsaved draft'}
                        {topic.draft_modified && topic.notes_saved ? ' · modified since save' : ''}
                      </span>
                    </div>
                    <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                      <Button size="sm" variant="secondary" onClick={() => setModifyOpen(o => !o)} disabled={modifying}>
                        <Wand2 size={13}/> Modify
                      </Button>
                      <Button size="sm" variant="secondary" onClick={generateNotes} disabled={generatingNotes}>
                        {generatingNotes ? <Loader2 size={13} className="spin"/> : <RefreshCw size={13}/>} Regenerate
                      </Button>
                      <Button size="sm" onClick={saveNotes} style={{ background:'var(--success-deep)', boxShadow:'none' }}>
                        <Save size={13}/> Save Notes
                      </Button>
                      <Button size="sm" variant="soft" onClick={markRevised} disabled={revised}>
                        <CheckCircle size={13}/> {revised ? 'Revised' : 'Mark Revised'}
                      </Button>
                    </div>
                  </div>

                  {modifyOpen && (
                    <Card style={{ marginBottom:14, background:'var(--lavender)' }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                        <b style={{ color:'var(--text)', fontSize:'0.9rem', display:'flex', alignItems:'center', gap:7 }}>
                          <Wand2 size={15} color="var(--primary)"/> Modify notes with AI
                        </b>
                        <button onClick={() => setModifyOpen(false)} style={{ background:'none', border:'none', color:'var(--icon-muted)', cursor:'pointer' }}><X size={15}/></button>
                      </div>
                      <p style={{ color:'var(--text-muted)', fontSize:'0.79rem', margin:'0 0 8px' }}>
                        Describe what to improve — only the relevant sections are rewritten.
                      </p>
                      <textarea value={modifyText} onChange={e=>setModifyText(e.target.value)}
                        placeholder='e.g. "Add more real-world examples to the concepts section"'
                        style={{ ...input, minHeight:68, resize:'vertical', marginBottom:10, background:'var(--surface)' }}/>
                      <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
                        {['Make it simpler','Add more examples','Add formulas','Add exam questions','Explain step by step'].map(s => (
                          <button key={s} onClick={() => runModify(s)} disabled={modifying}
                            style={{ fontSize:'0.75rem', padding:'5px 11px', borderRadius:999, cursor:'pointer', border:'1px solid var(--border-strong)', background:'var(--surface)', color:'var(--primary)', fontWeight:600 }}>
                            {s}
                          </button>
                        ))}
                        <Button size="sm" onClick={() => runModify()} disabled={modifying || !modifyText.trim()} style={{ marginLeft:'auto' }}>
                          {modifying ? <Loader2 size={13} className="spin"/> : <Wand2 size={13}/>} Apply
                        </Button>
                      </div>
                      {modifying && <p style={{ fontSize:'0.78rem', color:'var(--text-muted)', marginTop:8, display:'flex', alignItems:'center', gap:6 }}><Loader2 size={12} className="spin"/> AI is rewriting the relevant sections…</p>}
                    </Card>
                  )}

                  <Card style={{ padding:'1.8rem 2rem' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', paddingBottom:'1rem', marginBottom:'1.4rem', borderBottom:'1px solid var(--border)', flexWrap:'wrap', gap:8 }}>
                      <div>
                        <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--primary)', textTransform:'uppercase', letterSpacing:'0.05em' }}>
                          {topic.subject || 'Study Document'}
                        </div>
                        <h2 style={{ margin:'2px 0 0', fontSize:'1.3rem', color:'var(--text)' }}>{topic.name} — Complete Study Notes</h2>
                      </div>
                      <Badge tone="lavender">{sections.length} parts · Single Document</Badge>
                    </div>

                    <div className="study-doc">
                      {sections.map(s => {
                        const I = SECTION_ICONS[s.section] || FileText
                        return (
                          <section key={s.id} id={`note-sec-${s.section}`} className="study-doc-section" style={{ scrollMarginTop: 18 }}>
                            <h2>
                              <span style={{ width:28, height:28, borderRadius:8, background:'var(--lavender)', display:'inline-flex', alignItems:'center', justifyContent:'center', color:'var(--primary)', flexShrink:0 }}>
                                <I size={15} strokeWidth={1.9}/>
                              </span>
                              {s.title || s.section}
                            </h2>
                            <MarkdownMath content={s.body}/>
                          </section>
                        )
                      })}
                    </div>
                  </Card>
                </>
              )}
            </div>
          )}

          {/* ============ AI EXPLANATION TAB ============ */}
          {tab === 'explain' && (
            <div className="soft-card" style={{ padding:0, display:'flex', flexDirection:'column', height:'66vh', minHeight:460, overflow:'hidden' }}>
              <div style={{ padding:'0.9rem 1.2rem', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', background:'linear-gradient(90deg, var(--info-tint), var(--surface))' }}>
                <AiSpark width={36} height={36}/>
                <div>
                  <b style={{ color:'var(--text)', fontSize:'0.92rem' }}>AI Explanation &amp; Tutor — {topic.name}</b>
                  <div style={{ fontSize:'0.73rem', color:'var(--text-muted)' }}>Grounded in your saved notes and study materials</div>
                </div>
                <div style={{ marginLeft:'auto', display:'flex', gap:5, flexWrap:'wrap' }}>
                  {MODES.map(m => (
                    <button key={m.key} onClick={() => setChatMode(m.key)}
                      style={{
                        fontSize:'0.72rem', padding:'4px 10px', borderRadius:999, cursor:'pointer',
                        border:`1px solid ${chatMode===m.key ? 'var(--primary)' : 'var(--border)'}`,
                        background: chatMode===m.key ? 'var(--lavender)' : 'var(--surface)',
                        color: chatMode===m.key ? 'var(--primary)' : 'var(--text-muted)',
                        fontWeight: chatMode===m.key ? 700 : 550,
                      }}>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex:1, overflowY:'auto', padding:'1.1rem 1.2rem', display:'flex', flexDirection:'column', gap:10 }}>
                {msgs.length === 0 && !sending && (
                  <div style={{ textAlign:'center', margin:'auto 0', padding:'1rem' }}>
                    <AiSpark width={56} height={56}/>
                    <h3 style={{ margin:'10px 0 4px', fontSize:'1rem' }}>Ask for an explanation</h3>
                    <p style={{ color:'var(--text-muted)', fontSize:'0.84rem', maxWidth:420, margin:'0 auto 14px' }}>
                      Explore {topic.name} step by step, ask doubts, request examples, or practice a mock interview.
                    </p>
                    <div style={{ display:'flex', gap:8, justifyContent:'center', flexWrap:'wrap' }}>
                      {[
                        [`Explain ${topic.name} simply from scratch`, 'teacher'],
                        [`Give me 2 real-world examples of ${topic.name}`, 'examples'],
                        [`Quiz me orally on ${topic.name}`, 'revision'],
                      ].map(([prompt, m]) => (
                        <button key={prompt} onClick={() => { setChatMode(m); sendChat(prompt, m) }}
                          style={{ padding:'7px 13px', borderRadius:999, border:'1px solid var(--border-strong)', background:'var(--lavender)', color:'var(--primary)', fontSize:'0.78rem', fontWeight:600, cursor:'pointer' }}>
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {msgs.map((m, i) => (
                  <div key={i} style={{ alignSelf: m.role==='user' ? 'flex-end' : 'flex-start', maxWidth:'84%' }}>
                    <div style={{
                      padding:'0.75rem 1.05rem', borderRadius:14, fontSize:'0.87rem', lineHeight:1.6,
                      background: m.role==='user' ? 'linear-gradient(135deg,var(--primary),var(--primary-deep))' : 'var(--surface-alt)',
                      color: m.role==='user' ? '#fff' : 'var(--text)',
                      borderTopRightRadius: m.role==='user'?4:14, borderTopLeftRadius: m.role==='user'?14:4,
                      wordBreak:'break-word',
                    }}>
                      {m.role === 'user'
                        ? <span style={{ whiteSpace:'pre-wrap' }}>{m.content}</span>
                        : <MarkdownMath content={m.content}/>}
                    </div>
                  </div>
                ))}
                {sending && (
                  <div style={{ alignSelf:'flex-start' }}>
                    <div style={{ padding:'0.65rem 1rem', borderRadius:14, background:'var(--surface-alt)', display:'flex', gap:5, alignItems:'center' }}>
                      <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--primary)', animation:'bounce 1s infinite' }}/>
                      <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--primary)', animation:'bounce 1s 0.15s infinite' }}/>
                      <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--primary)', animation:'bounce 1s 0.3s infinite' }}/>
                    </div>
                  </div>
                )}
                <div ref={chatEnd}/>
              </div>

              <div style={{ padding:'0.85rem 1.2rem', borderTop:'1px solid var(--border)', display:'flex', gap:8 }}>
                <input value={chatInput} onChange={e=>setChatInput(e.target.value)}
                  onKeyDown={e => e.key==='Enter' && !e.shiftKey && (e.preventDefault(), sendChat())}
                  placeholder={`Ask about ${topic.name} (${MODES.find(m=>m.key===chatMode)?.label})…`}
                  style={{ ...input, flex:1 }}/>
                <Button onClick={() => sendChat()} disabled={sending || !chatInput.trim()} style={{ width:44, padding:0 }}>
                  <Send size={16}/>
                </Button>
              </div>
            </div>
          )}

          {/* ============ PRACTICE QUIZ TAB ============ */}
          {tab === 'quiz' && (
            <div>
              {notesLocked && assess.phase === 'idle' && (
                <EmptyState
                  illustration={<EmptyLearn/>}
                  title="Practice Quiz is locked"
                  message="Assessments are generated from your saved study notes. Open the Study Notes tab, review or generate notes, then click Save Notes to unlock."
                  action={<Button onClick={() => setTab('notes')}>Go to Study Notes</Button>}
                />
              )}

              {!notesLocked && assess.phase === 'idle' && (
                <Card style={{ background:'linear-gradient(180deg, var(--lavender), var(--surface) 38%)' }}>
                  <h3 style={{ margin:'0 0 4px', color:'var(--text)', display:'flex', alignItems:'center', gap:8 }}>
                    <Rocket size={18} color="var(--primary)"/> Practice Quiz — {topic.name}
                  </h3>
                  <p style={{ color:'var(--text-muted)', fontSize:'0.83rem', margin:'0 0 16px', lineHeight:1.5 }}>
                    Grounded in saved notes v{topic.notes_version} and uploaded materials. Objective questions auto-grade; written answers are AI-evaluated against a rubric.
                  </p>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:12 }}>
                    <div>
                      <label style={{ fontSize:'0.78rem', fontWeight:600, color:'var(--text-muted)', display:'block', marginBottom:5 }}>Questions</label>
                      <select value={assess.count} onChange={e=>setAssess(a=>({...a,count:+e.target.value}))} style={sel}>
                        {[5,8,10,15,20].map(n=><option key={n} value={n}>{n} questions</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize:'0.78rem', fontWeight:600, color:'var(--text-muted)', display:'block', marginBottom:5 }}>Difficulty</label>
                      <select value={assess.difficulty} onChange={e=>setAssess(a=>({...a,difficulty:e.target.value}))} style={sel}>
                        <option value="adaptive">Adaptive (AI picks)</option>
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize:'0.78rem', fontWeight:600, color:'var(--text-muted)', display:'block', marginBottom:5 }}>Time limit</label>
                      <select value={assess.timeLimit} onChange={e=>setAssess(a=>({...a,timeLimit:+e.target.value}))} style={sel}>
                        <option value={0}>No timer</option>
                        <option value={10}>10 minutes</option>
                        <option value={20}>20 minutes</option>
                        <option value={30}>30 minutes</option>
                        <option value={45}>45 minutes</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ marginTop:14 }}>
                    <label style={{ fontSize:'0.78rem', fontWeight:600, color:'var(--text-muted)', display:'block', marginBottom:6 }}>Question types (none selected = all applicable)</label>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                      {Object.keys(QTYPE_LABEL).map(t => {
                        const cur = assess.types || []
                        const on = cur.includes(t)
                        return (
                          <button key={t} onClick={() => {
                            const next = on ? cur.filter(x=>x!==t) : [...cur, t]
                            setAssess(a=>({...a, types: next.length ? next : null}))
                          }} style={{
                            fontSize:'0.75rem', padding:'5px 11px', borderRadius:999, cursor:'pointer',
                            border:`1px solid ${on ? 'var(--primary)' : 'var(--border)'}`,
                            background: on ? 'var(--lavender)' : 'var(--surface)',
                            color: on ? 'var(--primary)' : 'var(--text-muted)',
                            fontWeight: on ? 700 : 500,
                          }}>
                            {QTYPE_LABEL[t]}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <Button onClick={startAssessment} disabled={assess.loading} style={{ marginTop:18 }}>
                    {assess.loading ? <Loader2 size={15} className="spin"/> : <Rocket size={15}/>} Generate Practice Quiz
                  </Button>
                </Card>
              )}

              {assess.phase === 'loading' && (
                <Card style={{ textAlign:'center', padding:'3rem' }}>
                  <Loader2 size={28} className="spin" color="var(--primary)"/>
                  <p style={{ color:'var(--text-muted)', marginTop:12 }}>Generating questions grounded in your saved notes…</p>
                </Card>
              )}

              {assess.phase === 'taking' && (
                <div>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12, flexWrap:'wrap', gap:8 }}>
                    <Badge tone="lavender">
                      {Object.keys(assess.answers).length}/{assess.questions.length} answered
                    </Badge>
                    <div style={{ display:'flex', gap:12, alignItems:'center' }}>
                      {assess.timeLeft > 0 && (
                        <span style={{ fontSize:'0.82rem', fontWeight:700, color: assess.timeLeft < 60 ? 'var(--error)' : 'var(--text-muted)', display:'flex', alignItems:'center', gap:5 }}>
                          <Timer size={14}/> {Math.floor(assess.timeLeft/60)}:{String(assess.timeLeft%60).padStart(2,'0')}
                        </span>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => { if(timerRef.current) clearInterval(timerRef.current); setAssess(a=>({...a,phase:'idle',questions:[],answers:{},timeLeft:0})) }}>
                        Exit Quiz
                      </Button>
                    </div>
                  </div>
                  {assess.questions.map((q, i) => (
                    <Card key={i} style={{ marginBottom:12 }}>
                      <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:8, flexWrap:'wrap' }}>
                        <Badge tone="primary">Q{i + 1} · {QTYPE_LABEL[q.type]||q.type}</Badge>
                        <span style={{ fontSize:'0.72rem', color:'var(--text-faint)' }}>~{q.estimated_time||45}s</span>
                        {AUTO_TYPES.has(q.type) ? <Badge tone="success">auto-graded</Badge> : <Badge tone="info">AI-evaluated</Badge>}
                      </div>
                      <p style={{ color:'var(--text)', fontWeight:600, fontSize:'0.93rem', margin:'0 0 12px', whiteSpace:'pre-wrap' }}>{q.question_text}</p>

                      {(q.type === 'mcq' || q.type === 'truefalse' || q.type === 'assertion_reason') ? (
                        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                          {(q.options||[]).map((opt, oi) => {
                            const selectedOpt = assess.answers[i]?.selected === oi
                            return (
                              <button key={oi} onClick={() => setAnswer(i, 'selected', oi)}
                                style={{
                                  textAlign:'left', padding:'0.7rem 1rem', borderRadius:12, cursor:'pointer',
                                  fontFamily:'Source Sans 3,sans-serif', fontSize:'0.86rem',
                                  border: selectedOpt ? '2px solid var(--primary)' : '1.5px solid var(--border)',
                                  background: selectedOpt ? 'var(--lavender)' : 'var(--surface)',
                                  color: selectedOpt ? 'var(--primary)' : 'var(--text)',
                                  fontWeight: selectedOpt ? 650 : 400,
                                }}>
                                {String.fromCharCode(65+oi)}. {opt}
                              </button>
                            )
                          })}
                        </div>
                      ) : (
                        <textarea placeholder={q.type === 'coding' ? 'Write your code / pseudocode here…' : 'Type your answer…'}
                          value={assess.answers[i]?.text_answer || ''}
                          onChange={e => setAnswer(i, 'text_answer', e.target.value)}
                          style={{ ...input, minHeight: q.type==='long_answer'||q.type==='case' ? 130 : 85, fontFamily: q.type==='coding'?'monospace':'Source Sans 3,sans-serif', resize:'vertical' }}/>
                      )}
                    </Card>
                  ))}
                  <Button onClick={submitAssessment} style={{ background:'var(--success-deep)', boxShadow:'none' }}>
                    <Award size={16}/> Submit Assessment
                  </Button>
                </div>
              )}

              {assess.phase === 'done' && assess.result && (
                <AssessmentResult result={assess.result} questions={assess.questions}
                  onRestart={() => setAssess(a=>({...a,phase:'idle',questions:[],answers:{},result:null,timeLeft:0}))}/>
              )}
            </div>
          )}

          {/* ============ LEARNING PROGRESS TAB ============ */}
          {tab === 'progress' && (
            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
              <Card>
                <div style={{ display:'flex', alignItems:'center', gap:20, flexWrap:'wrap' }}>
                  <ProgressRing value={masteryScore} size={96} stroke={10} color={masteryScore >= 75 ? 'var(--success)' : pal.solidDeep}>
                    <span style={{ fontSize:'1.3rem', fontWeight:800 }}>{masteryScore}%</span>
                  </ProgressRing>
                  <div style={{ flex:1, minWidth:200 }}>
                    <h3 style={{ margin:'0 0 6px', fontSize:'1.05rem' }}>Topic Mastery Breakdown</h3>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(120px, 1fr))', gap:10 }}>
                      <div style={{ padding:'8px 12px', borderRadius:12, background:'var(--lavender)' }}>
                        <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>Accuracy</div>
                        <div style={{ fontSize:'1.1rem', fontWeight:800, color:'var(--primary)' }}>{Math.round(mastery.accuracy || 0)}%</div>
                      </div>
                      <div style={{ padding:'8px 12px', borderRadius:12, background:'var(--success-tint)' }}>
                        <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>Retention</div>
                        <div style={{ fontSize:'1.1rem', fontWeight:800, color:'var(--success-deep)' }}>{Math.round(mastery.retention_score ?? 100)}%</div>
                      </div>
                      <div style={{ padding:'8px 12px', borderRadius:12, background:'var(--info-tint)' }}>
                        <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>Attempts</div>
                        <div style={{ fontSize:'1.1rem', fontWeight:800, color:'var(--info-deep, #2E6FA8)' }}>{mastery.attempts || 0}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>

              <Card>
                <h3 style={{ margin:'0 0 10px', fontSize:'0.98rem' }}>Recent Assessment Attempts</h3>
                {attempts.length === 0 ? (
                  <p style={{ margin:0, fontSize:'0.84rem', color:'var(--text-muted)' }}>
                    No assessment attempts recorded for this topic yet. Take a Practice Quiz to start tracking progress.
                  </p>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    {attempts.map((a, idx) => (
                      <div key={a.id || idx} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                        <div>
                          <div style={{ fontSize:'0.85rem', fontWeight:650, color:'var(--text)' }}>Attempt #{a.id || (attempts.length - idx)}</div>
                          <div style={{ fontSize:'0.74rem', color:'var(--text-muted)' }}>
                            {a.created_at ? new Date(a.created_at).toLocaleDateString() : 'Recorded session'}
                            {a.total_time ? ` · ${Math.round(a.total_time)}s` : ''}
                          </div>
                        </div>
                        <Badge tone={(a.ai_score ?? a.accuracy ?? 0) >= 70 ? 'success' : 'warning'}>
                          {Math.round(a.ai_score ?? a.accuracy ?? 0)}%
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>

        {/* RIGHT: Learning Progress & Recommended Practice */}
        <aside style={{ display:'flex', flexDirection:'column', gap:14, position:'sticky', top:16 }}>
          <Card style={{ textAlign:'center' }}>
            <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-faint)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:10 }}>
              Learning Progress
            </div>
            <ProgressRing value={masteryScore} size={92} stroke={9} color={masteryScore >= 75 ? 'var(--success)' : 'var(--primary)'}>
              <span style={{ fontSize:'1.2rem', fontWeight:800 }}>{masteryScore}%</span>
            </ProgressRing>
            <div style={{ fontWeight:700, fontSize:'0.92rem', marginTop:10 }}>Topic Mastery</div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginTop:12 }}>
              <div style={{ padding:'8px', borderRadius:12, background:'var(--info-tint)' }}>
                <div style={{ fontSize:'0.68rem', color:'var(--text-muted)' }}>Accuracy</div>
                <div style={{ fontWeight:800, fontSize:'0.98rem', color:'var(--info-deep, #2E6FA8)' }}>{Math.round(mastery.accuracy||0)}%</div>
              </div>
              <div style={{ padding:'8px', borderRadius:12, background:'var(--warning-tint)' }}>
                <div style={{ fontSize:'0.68rem', color:'var(--text-muted)' }}>Attempts</div>
                <div style={{ fontWeight:800, fontSize:'0.98rem', color:'var(--warning)' }}>{mastery.attempts||0}</div>
              </div>
            </div>
          </Card>

          <Card style={{ background:'linear-gradient(180deg, var(--lavender), var(--surface) 65%)' }}>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
              <Brain size={16} color="var(--primary)"/>
              <span style={{ fontWeight:700, fontSize:'0.88rem' }}>Recommended Practice</span>
            </div>
            {plan?.recommendation ? (
              <div style={{ fontSize:'0.8rem', color:'var(--text-soft)', display:'flex', flexDirection:'column', gap:6, lineHeight:1.45 }}>
                <div><b>Focus:</b> {(plan.recommendation.what||[]).join(', ') || topic.name}</div>
                <div><b>When:</b> {plan.recommendation.when}</div>
                <div><b>Volume:</b> {plan.recommendation.how_much}</div>
                <div><b>Difficulty:</b> {plan.recommendation.how_difficult}</div>
              </div>
            ) : (
              <p style={{ margin:0, fontSize:'0.8rem', color:'var(--text-muted)', lineHeight:1.45 }}>
                Review your study notes, then take a short adaptive quiz to calibrate your spaced revision plan.
              </p>
            )}
            <div style={{ display:'flex', flexDirection:'column', gap:8, marginTop:12 }}>
              <Button size="sm" onClick={() => setTab('quiz')} style={{ width:'100%' }}>
                <Rocket size={13}/> Start Practice Quiz
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setTab('explain')} style={{ width:'100%' }}>
                <MessageCircle size={13}/> Ask AI Tutor
              </Button>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  )
}

// ================= results view =================
function AssessmentResult({ result, questions, onRestart }) {
  const [showAll, setShowAll] = useState(false)
  const score = result.ai_score ?? result.accuracy
  const gradeColor = score == null ? 'var(--primary)' : score >= 70 ? 'var(--success-deep)' : score >= 40 ? 'var(--warning)' : 'var(--error)'
  const typeEntries = Object.entries(result.type_performance || {})

  return (
    <div>
      <Card style={{ textAlign:'center', padding:'1.6rem', marginBottom:14, background:'linear-gradient(155deg, var(--success-tint), var(--surface) 50%, var(--lavender))' }}>
        <Award size={38} color={gradeColor} style={{ margin:'0 auto 8px' }}/>
        <h2 style={{ margin:'0 0 4px', color:'var(--text)' }}>
          {score != null ? `${Math.round(score)}%` : 'Completed'}
          {result.accuracy != null && result.ai_score != null && result.accuracy !== result.ai_score && (
            <span style={{ fontSize:'0.85rem', color:'var(--text-muted)', fontWeight:500 }}> · objective {result.accuracy}%</span>
          )}
        </h2>
        <p style={{ color:'var(--text-muted)', fontSize:'0.82rem', margin:0 }}>
          {result.correct}/{result.gradable} questions at ≥70% · attempt #{result.attempt_id}
          {result.total_time ? ` · ${Math.round(result.total_time)}s` : ''}
        </p>
        {result.ai_grading_error && (
          <p style={{ color:'var(--warning)', fontSize:'0.78rem', marginTop:8 }}>AI grading was unavailable for written answers — those show model answers for self-review.</p>
        )}
      </Card>

      {typeEntries.length > 0 && (
        <Card style={{ marginBottom:14 }}>
          <b style={{ color:'var(--text)', fontSize:'0.86rem', display:'block', marginBottom:10 }}>Performance by question type</b>
          <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
            {typeEntries.map(([t, v]) => (
              <div key={t} style={{ flex:'1 1 120px', padding:'10px 12px', borderRadius:12, background:'var(--surface-alt)' }}>
                <div style={{ fontSize:'0.72rem', color:'var(--text-muted)' }}>{QTYPE_LABEL[t]||t} · {v.count}q</div>
                <div style={{ fontWeight:700, fontSize:'1.05rem', color: v.avg==null?'var(--icon-muted)': v.avg>=70?'var(--success-deep)': v.avg>=40?'var(--warning)':'var(--error)' }}>
                  {v.avg==null ? '—' : `${Math.round(v.avg)}%`}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(result.recommendations||[]).length > 0 && (
        <Card style={{ marginBottom:14, background:'var(--info-tint)' }}>
          <b style={{ color:'var(--text)', fontSize:'0.86rem', display:'block', marginBottom:8 }}>Recommendations</b>
          {result.recommendations.map((r,i) => <p key={i} style={{ color:'var(--text-soft)', fontSize:'0.83rem', margin:'4px 0' }}>→ {r}</p>)}
        </Card>
      )}

      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
        <b style={{ color:'var(--text)', fontSize:'0.92rem' }}>Answer review</b>
        <button onClick={() => setShowAll(s => !s)} style={{ background:'none', border:'none', color:'var(--primary)', fontWeight:650, cursor:'pointer', fontSize:'0.82rem' }}>
          {showAll ? 'Show incorrect only' : 'Show all'}
        </button>
      </div>
      {result.results.filter(r => showAll || r.correct === false || (r.score != null && r.score < 70)).map((r, i) => {
        const q = questions[r.index]
        const wrong = r.correct === false || (r.score != null && r.score < 70)
        return (
          <Card key={i} style={{ marginBottom:10, opacity: wrong ? 1 : 0.85 }}>
            <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:6, flexWrap:'wrap' }}>
              <Badge tone={r.correct===true || (r.score!=null&&r.score>=70) ? 'success' : r.correct===false ? 'error' : 'primary'}>
                {r.correct===true?'Correct':r.correct===false?'Wrong': r.score!=null?`${Math.round(r.score)}%`:QTYPE_LABEL[r.type]||r.type}
              </Badge>
              <span style={{ fontSize:'0.72rem', color:'var(--text-faint)' }}>{QTYPE_LABEL[r.type]||r.type}</span>
              {r.auto_graded ? <span style={{ fontSize:'0.7rem', color:'var(--text-muted)' }}>auto-graded</span> : <span style={{ fontSize:'0.7rem', color:'var(--primary)' }}>AI-evaluated · estimate</span>}
            </div>
            <p style={{ color:'var(--text)', fontWeight:600, fontSize:'0.89rem', margin:'0 0 8px', whiteSpace:'pre-wrap' }}>{q?.question_text}</p>
            {r.user_answer != null && r.user_answer !== '' && (
              <div style={{ fontSize:'0.82rem', color:'var(--text-soft)', background:'var(--surface-alt)', borderRadius:10, padding:'8px 12px', lineHeight:1.5, marginBottom:6 }}>
                <b>Your answer:</b> {typeof r.user_answer === 'number' ? (q?.options?.[r.user_answer] ?? r.user_answer) : r.user_answer}
              </div>
            )}
            {r.auto_graded === false && (
              <div style={{ fontSize:'0.82rem', color:'var(--text-soft)', background:'var(--success-tint)', borderRadius:10, padding:'10px 12px', lineHeight:1.5 }}>
                {r.feedback && <div style={{ marginBottom:6 }}><b>AI feedback:</b> {r.feedback}</div>}
                {r.missing && <div style={{ marginBottom:6, color:'var(--warning)' }}><b>Missing:</b> {r.missing}</div>}
                <div><b>Model answer:</b> {r.model_answer}</div>
                {r.explanation && <div style={{ marginTop:6, opacity:0.9 }}><b>Why:</b> {r.explanation}</div>}
              </div>
            )}
            {r.auto_graded && r.correct === false && (
              <div style={{ fontSize:'0.81rem', color:'var(--warning)', background:'var(--warning-tint)', borderRadius:10, padding:'8px 10px' }}>
                <b>Correct: {r.correct_answer ?? (q?.options?.[q?.correct_answer])}</b>{r.explanation ? ` — ${r.explanation}` : ''}
              </div>
            )}
          </Card>
        )
      })}
      {result.results.length > 0 && (
        <Button variant="soft" onClick={onRestart} style={{ marginTop:6 }}>New Assessment</Button>
      )}
    </div>
  )
}

/* NoteBody replaced by MarkdownMath single-document renderer */
