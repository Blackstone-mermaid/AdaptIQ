import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { topicsAPI, tutorAPI } from '../services/api'
import {
  ArrowLeft, Upload, FileText, Trash2, CheckCircle, Rocket,
  MessageCircle, Send, Loader2, ChevronDown, ChevronRight,
  Brain, Clock, Target, RefreshCw, Award, AlertCircle, BookOpen,
  Lock, Save, Wand2, Timer, X,
} from 'lucide-react'
import toast from 'react-hot-toast'

const card = { background:'#fff', borderRadius:16, padding:'1.2rem 1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const input = { width:'100%', padding:'0.6rem 0.85rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.88rem', fontFamily:'Sora,sans-serif', outline:'none', boxSizing:'border-box' }

// NOTE_SECTIONS order defined in backend/ai/grok_engine.py
const SECTION_ORDER = ['introduction','concept','definitions','subtopics','detailed','comparison','formulas','examples','advantages','misconceptions','exam_points','interview','key_takeaways','cheatsheet','summary',
  // legacy keys from notes generated before the upgrade
  'intermediate','advanced','mindmap','mistakes']
const SECTION_ICONS = {
  introduction:'📌', concept:'📘', definitions:'📖', subtopics:'🧩', detailed:'🔬',
  comparison:'⚖️', formulas:'∑', examples:'💡', advantages:'📊', misconceptions:'⚠️',
  exam_points:'🎯', interview:'🎤', key_takeaways:'📝', cheatsheet:'⚡', summary:'🏁',
  intermediate:'🧠', advanced:'🚀', mindmap:'🕸️', mistakes:'⚠️',
}
const QTYPE_LABEL = {
  mcq:'MCQ', truefalse:'True/False', assertion_reason:'Assertion-Reason',
  fillup:'Fill-up', subjective:'Short Answer', long_answer:'Long Answer',
  case:'Case-Based', scenario:'Scenario', application:'Application',
  coding:'Coding', interview:'Interview', conceptual:'Conceptual',
}
const AUTO_TYPES = new Set(['mcq','truefalse','assertion_reason'])
const MODES = [
  { key:'doubt', label:'Ask Doubt' }, { key:'explain', label:'Explain' },
  { key:'hint', label:'Hint' }, { key:'examples', label:'Examples' },
  { key:'revision', label:'Oral Revision' }, { key:'mock_interview', label:'Mock Interview' },
  { key:'next', label:'What Next?' },
]
const ACCEPT = '.pdf,.docx,.pptx,.txt,.md'

export default function TopicRoomPage() {
  const { topicId } = useParams()
  const navigate = useNavigate()
  const [topic, setTopic] = useState(null)
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('notes')
  const [openSections, setOpenSections] = useState({})
  const [generatingNotes, setGeneratingNotes] = useState(false)
  const [revised, setRevised] = useState(false)
  const fileRef = useRef(null)

  const load = () => {
    Promise.all([topicsAPI.get(topicId), topicsAPI.revisionPlan(topicId).catch(()=>({data:null}))])
      .then(([t, p]) => { setTopic(t.data); setPlan(p.data) })
      .catch(() => { toast.error('Topic not found'); navigate(-1) })
      .finally(() => setLoading(false))
  }
  useEffect(load, [topicId])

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
      toast.success('Marked as revised — RL memory updated')
      load()
    } catch { toast.error('Failed to log revision') }
  }

  const toggleSection = (s) => setOpenSections(o => ({ ...o, [s]: !o[s] }))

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

  // countdown timer -> auto submit on expiry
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

  // ---------- tutor ----------
  const [msgs, setMsgs] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatMode, setChatMode] = useState('doubt')
  const [sending, setSending] = useState(false)
  const chatEnd = useRef(null)

  useEffect(() => {
    if (tab === 'tutor' && msgs.length === 0) {
      tutorAPI.history(topicId).then(r => setMsgs(r.data.messages || [])).catch(() => {})
    }
  }, [tab])
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs])

  const sendChat = async () => {
    const text = chatInput.trim()
    if (!text || sending) return
    setChatInput('')
    setMsgs(m => [...m, { role: 'user', content: text, _local: true }])
    setSending(true)
    try {
      const r = await tutorAPI.chat(topicId, { message: text, mode: chatMode })
      setMsgs(m => [...m, { role: 'assistant', content: r.data.reply }])
    } catch (e) {
      setMsgs(m => [...m, { role: 'assistant', content: `⚠️ ${e.response?.data?.detail || 'Tutor unavailable'}` }])
    } finally { setSending(false) }
  }

  if (loading) return (
    <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}>
      <div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>
    </div>
  )
  if (!topic) return null

  const mastery = topic.mastery || {}
  const sections = [...(topic.content || [])].sort(
    (a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section)
  )
  const notesLocked = !topic.notes_saved

  const TABS = [
    { key: 'notes', label: 'Study Notes', icon: BookOpen },
    { key: 'materials', label: `Materials (${topic.resources?.length || 0})`, icon: Upload },
    { key: 'test', label: 'Test Yourself', icon: Rocket },
    { key: 'tutor', label: 'AI Tutor', icon: MessageCircle },
  ]

  return (
    <div style={{maxWidth:1000,margin:'0 auto',padding:'1.5rem'}}>
      <button onClick={() => navigate(`/rooms/${topic.study_room_id}`)} style={{display:'flex',alignItems:'center',gap:6,background:'none',border:'none',color:'#7F77DD',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',marginBottom:12}}>
        <ArrowLeft size={15}/> Back to room
      </button>

      {/* header */}
      <div style={{...card,marginBottom:16}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:12}}>
          <div>
            <h1 style={{fontSize:'1.4rem',fontWeight:700,color:'#3C3489',margin:0}}>{topic.name}</h1>
            {topic.description && <p style={{color:'#8B84B8',fontSize:'0.85rem',margin:'4px 0 0'}}>{topic.description}</p>}
            <div style={{display:'flex',gap:8,marginTop:8,flexWrap:'wrap',alignItems:'center'}}>
              {topic.subject && <span style={{fontSize:'0.72rem',color:'#6B63A3',background:'#F0EFFE',padding:'2px 10px',borderRadius:12}}>{topic.subject}</span>}
              {topic.learning_goal && <span style={{fontSize:'0.72rem',color:'#7F77DD',background:'#EEEDFE',padding:'2px 10px',borderRadius:12}}>{topic.learning_goal}</span>}
              {topic.notes_saved ? (
                <span style={{fontSize:'0.72rem',color:'#1D9E75',background:'#E1F5EE',padding:'2px 10px',borderRadius:12,display:'inline-flex',alignItems:'center',gap:4}}>
                  <CheckCircle size={11}/> Notes saved · v{topic.notes_version}
                  {topic.notes_saved_at && <span style={{color:'#6B63A3'}}>· {new Date(topic.notes_saved_at).toLocaleDateString()}</span>}
                  {topic.draft_modified && <span style={{color:'#EF9F27'}}>· unsaved changes</span>}
                </span>
              ) : sections.length > 0 ? (
                <span style={{fontSize:'0.72rem',color:'#B45309',background:'#FEF3E0',padding:'2px 10px',borderRadius:12}}>Draft notes — not saved yet</span>
              ) : null}
            </div>
          </div>
          <div style={{display:'flex',gap:14,alignItems:'center'}}>
            <Stat icon={Target} label="Mastery" value={`${Math.round(mastery.score||0)}%`} color="#7F77DD"/>
            <Stat icon={Brain} label="Accuracy" value={`${Math.round(mastery.accuracy||0)}%`} color="#1D9E75"/>
            <Stat icon={Clock} label="Attempts" value={mastery.attempts||0} color="#EF9F27"/>
          </div>
        </div>

        {/* revision plan strip */}
        {plan?.recommendation && (
          <div style={{marginTop:14,padding:'10px 14px',background:'#F8F7FF',borderRadius:12,border:'1px solid rgba(127,119,221,0.15)',fontSize:'0.8rem',color:'#4A4185',display:'flex',flexWrap:'wrap',gap:'6px 18px',alignItems:'center'}}>
            <span style={{fontWeight:700,color:'#534AB7'}}>🧠 Revision plan:</span>
            <span>What: {(plan.recommendation.what||[]).join(', ')}</span>
            <span>When: <b>{plan.recommendation.when}</b></span>
            <span>How much: <b>{plan.recommendation.how_much}</b></span>
            <span>Difficulty: <b>{plan.recommendation.how_difficult}</b></span>
          </div>
        )}

        {/* tabs */}
        <div style={{display:'flex',gap:6,marginTop:16,borderBottom:'1px solid rgba(127,119,221,0.12)',paddingBottom:0,flexWrap:'wrap'}}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              style={{display:'flex',alignItems:'center',gap:7,background:'none',border:'none',borderBottom: tab===t.key ? '2px solid #7F77DD' : '2px solid transparent',
                padding:'8px 14px',fontWeight: tab===t.key ? 700 : 500, color: tab===t.key ? '#534AB7' : '#8B84B8',
                cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',marginBottom:-1}}>
              <t.icon size={15}/>{t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ============ NOTES TAB ============ */}
      {tab === 'notes' && (
        <div>
          {topic.status === 'processing' && (
            <div style={{...card,textAlign:'center',padding:'2rem'}}>
              <Loader2 size={28} className="spin" color="#7F77DD"/>
              <p style={{color:'#8B84B8',marginTop:10}}>AI is generating your study notes… this can take a minute.</p>
            </div>
          )}

          {sections.length === 0 && topic.status !== 'processing' && (
            <div style={{...card,textAlign:'center',padding:'2.5rem'}}>
              <BookOpen size={40} color="#B4ADEC" style={{marginBottom:10}}/>
              <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>No study notes yet</h3>
              <p style={{color:'#8B84B8',fontSize:'0.85rem',margin:'0 0 14px',maxWidth:440,marginLeft:'auto',marginRight:'auto'}}>
                {topic.resources?.length
                  ? `${topic.resources.length} material${topic.resources.length>1?'s':''} indexed. Generate comprehensive notes: explanations, definitions, formulas, examples, exam points & more.`
                  : 'Add a description or upload materials in the Materials tab, then generate AI study notes.'}
              </p>
              <button onClick={generateNotes} disabled={generatingNotes}
                style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.6rem 1.3rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'inline-flex',alignItems:'center',gap:8}}>
                {generatingNotes ? <Loader2 size={15} className="spin"/> : <Brain size={15}/>} Generate Study Notes
              </button>
            </div>
          )}

          {sections.length > 0 && (
            <>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12,flexWrap:'wrap',gap:10}}>
                <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:0}}>
                  {sections.length} sections
                  {topic.notes_saved ? ` · saved v${topic.notes_version}` : ' · unsaved draft'}
                  {topic.draft_modified && topic.notes_saved ? ' · modified since save' : ''}
                </p>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                  <button onClick={() => setModifyOpen(o => !o)} disabled={modifying}
                    style={{background:'#fff',border:'1px solid rgba(127,119,221,0.3)',color:'#534AB7',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    <Wand2 size={13}/> Modify Notes
                  </button>
                  <button onClick={generateNotes} disabled={generatingNotes}
                    style={{background:'#fff',border:'1px solid rgba(127,119,221,0.3)',color:'#534AB7',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    {generatingNotes ? <Loader2 size={13} className="spin"/> : <RefreshCw size={13}/>} Regenerate
                  </button>
                  <button onClick={saveNotes}
                    style={{background:'linear-gradient(135deg,#1D9E75,#0F7A55)',color:'#fff',border:'none',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    <Save size={13}/> Save Notes
                  </button>
                  <button onClick={markRevised} disabled={revised}
                    style={{background: revised ? '#E1F5EE' : '#F0EFFE',color: revised ? '#1D9E75' : '#534AB7',border:'none',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor: revised?'default':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    <CheckCircle size={14}/>{revised ? 'Revised ✓' : 'Mark as Revised'}
                  </button>
                </div>
              </div>

              {/* modify-notes panel */}
              {modifyOpen && (
                <div style={{...card,marginBottom:12,border:'1px solid rgba(127,119,221,0.3)',background:'#FBFAFF'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
                    <b style={{color:'#3C3489',fontSize:'0.88rem',display:'flex',alignItems:'center',gap:7}}><Wand2 size={15} color="#7F77DD"/> Modify notes with AI</b>
                    <button onClick={() => setModifyOpen(false)} style={{background:'none',border:'none',color:'#B4ADEC',cursor:'pointer'}}><X size={15}/></button>
                  </div>
                  <p style={{color:'#8B84B8',fontSize:'0.78rem',margin:'0 0 8px'}}>
                    Tell the AI what to change — e.g. "Explain deadlocks in more detail", "Add real-world examples", "Make it simpler", "Add a comparison table". Only the relevant sections are rewritten; the rest stay untouched.
                  </p>
                  <textarea value={modifyText} onChange={e=>setModifyText(e.target.value)}
                    placeholder='e.g. "Add more real-world examples to the concepts section"'
                    style={{...input,minHeight:64,resize:'vertical',marginBottom:8}}/>
                  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                    {['Make it simpler','Add more examples','Add formulas','Add exam questions','Explain step by step'].map(s => (
                      <button key={s} onClick={() => runModify(s)} disabled={modifying}
                        style={{fontSize:'0.75rem',padding:'4px 10px',borderRadius:14,cursor:'pointer',border:'1px solid rgba(127,119,221,0.3)',background:'#fff',color:'#534AB7',fontFamily:'Sora,sans-serif'}}>
                        {s}
                      </button>
                    ))}
                    <button onClick={() => runModify()} disabled={modifying || !modifyText.trim()}
                      style={{marginLeft:'auto',background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.5rem 1.1rem',fontWeight:600,fontSize:'0.8rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6,opacity: modifyText.trim()?1:0.6}}>
                      {modifying ? <Loader2 size={13} className="spin"/> : <Wand2 size={13}/>} Apply Changes
                    </button>
                  </div>
                  {modifying && <p style={{fontSize:'0.78rem',color:'#6B63A3',marginTop:8,display:'flex',alignItems:'center',gap:6}}><Loader2 size={12} className="spin"/> AI is rewriting the relevant sections…</p>}
                </div>
              )}

              {sections.map(s => (
                <div key={s.id} style={{...card,marginBottom:10,padding:0,overflow:'hidden'}}>
                  <button onClick={() => toggleSection(s.section)}
                    style={{width:'100%',display:'flex',alignItems:'center',gap:10,padding:'0.9rem 1.2rem',background:'none',border:'none',cursor:'pointer',textAlign:'left',fontFamily:'Sora,sans-serif'}}>
                    {openSections[s.section] ? <ChevronDown size={16} color="#7F77DD"/> : <ChevronRight size={16} color="#7F77DD"/>}
                    <span style={{fontSize:'1.1rem'}}>{SECTION_ICONS[s.section] || '📄'}</span>
                    <span style={{fontWeight:700,color:'#3C3489',fontSize:'0.92rem'}}>{s.title || s.section}</span>
                  </button>
                  {openSections[s.section] && (
                    <div style={{padding:'0 1.2rem 1.1rem',borderTop:'1px solid rgba(127,119,221,0.08)'}}>
                      <NoteBody body={s.body}/>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* ============ MATERIALS TAB ============ */}
      {tab === 'materials' && (
        <div>
          <input ref={fileRef} type="file" multiple accept={ACCEPT} style={{display:'none'}} onChange={upload}/>
          <div style={{...card,display:'flex',alignItems:'center',gap:14,marginBottom:14,flexWrap:'wrap'}}>
            <Upload size={22} color="#7F77DD"/>
            <div style={{flex:1,minWidth:200}}>
              <b style={{color:'#3C3489',fontSize:'0.9rem'}}>Upload study materials</b>
              <p style={{color:'#8B84B8',fontSize:'0.78rem',margin:'2px 0 0'}}>Select multiple files at once — PDF, DOCX, PPTX, TXT or MD, up to 10 per batch (15 MB each). Text is extracted and used to ground AI notes, tests & tutor.</p>
            </div>
            <button onClick={() => fileRef.current?.click()} disabled={uploading}
              style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1.1rem',fontWeight:600,cursor: uploading?'wait':'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.83rem',display:'flex',alignItems:'center',gap:6,opacity: uploading?0.6:1}}>
              {uploading ? <Loader2 size={14} className="spin"/> : <Upload size={14}/>} {uploading ? 'Processing…' : 'Choose Files'}
            </button>
          </div>

          {uploading && (
            <div style={{...card,textAlign:'center',padding:'1.4rem',marginBottom:14}}>
              <Loader2 size={24} className="spin" color="#7F77DD"/>
              <p style={{color:'#8B84B8',fontSize:'0.85rem',marginTop:8}}>Extracting text from your documents…</p>
            </div>
          )}

          {uploadResults && (
            <div style={{...card,marginBottom:14,padding:'0.9rem 1.1rem'}}>
              <b style={{color:'#3C3489',fontSize:'0.85rem',display:'block',marginBottom:8}}>Upload results</b>
              {uploadResults.map((r, i) => (
                <div key={i} style={{display:'flex',alignItems:'center',gap:8,fontSize:'0.82rem',padding:'4px 0',color: r.status==='indexed' ? '#1D9E75' : '#D4537E'}}>
                  {r.status==='indexed' ? <CheckCircle size={14}/> : <AlertCircle size={14}/>}
                  <span style={{flex:1}}>{r.filename}</span>
                  <span style={{color:'#8B84B8'}}>{r.status==='indexed' ? `${(r.chars/1000).toFixed(1)}k chars` : r.error}</span>
                </div>
              ))}
              <button onClick={() => setUploadResults(null)} style={{background:'none',border:'none',color:'#B4ADEC',cursor:'pointer',fontSize:'0.78rem',marginTop:6}}>Dismiss</button>
            </div>
          )}

          {(topic.resources||[]).length === 0 && !uploading && (
            <p style={{color:'#B4ADEC',fontSize:'0.85rem',textAlign:'center',padding:'1rem'}}>No files yet — upload lecture notes, papers or slides to ground the AI.</p>
          )}
          {(topic.resources||[]).map(r => (
            <div key={r.id} style={{...card,display:'flex',alignItems:'center',gap:12,marginBottom:8}}>
              <FileText size={18} color="#7F77DD"/>
              <div style={{flex:1}}>
                <b style={{color:'#3C3489',fontSize:'0.88rem'}}>{r.filename}</b>
                <span style={{fontSize:'0.75rem',color:'#B4ADEC',marginLeft:8}}>{r.file_type?.toUpperCase()} · {(r.chars/1000).toFixed(1)}k chars</span>
              </div>
              <button onClick={() => delResource(r.id)} style={{background:'none',border:'none',color:'#C9C4E8',cursor:'pointer'}}><Trash2 size={15}/></button>
            </div>
          ))}
        </div>
      )}

      {/* ============ TEST YOURSELF TAB ============ */}
      {tab === 'test' && (
        <div>
          {notesLocked && assess.phase === 'idle' && (
            <div style={{...card,maxWidth:560,textAlign:'center',padding:'2rem'}}>
              <Lock size={34} color="#B4ADEC" style={{marginBottom:10}}/>
              <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>Test Yourself is locked</h3>
              <p style={{color:'#8B84B8',fontSize:'0.85rem',margin:'0 0 14px'}}>
                Tests are generated from your <b>saved</b> study notes. Generate notes in the Study Notes tab, review them, then click <b>Save Notes</b> to unlock.
              </p>
              <button onClick={() => setTab('notes')}
                style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                Go to Study Notes
              </button>
            </div>
          )}

          {!notesLocked && assess.phase === 'idle' && (
            <div style={{...card,maxWidth:620}}>
              <h3 style={{margin:'0 0 4px',color:'#3C3489',display:'flex',alignItems:'center',gap:8}}><Rocket size={18} color="#7F77DD"/> Test Yourself</h3>
              <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:'0 0 16px'}}>
                AI generates a mixed assessment grounded in your saved notes v{topic.notes_version} + uploaded materials + your performance. Objective questions auto-grade; written answers are AI-evaluated against a rubric (scores are estimates).
              </p>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div>
                  <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:4}}>Questions</label>
                  <select value={assess.count} onChange={e=>setAssess(a=>({...a,count:+e.target.value}))} style={sel}>
                    {[5,8,10,15,20].map(n=><option key={n} value={n}>{n} questions</option>)}
                  </select>
                </div>
                <div>
                  <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:4}}>Difficulty</label>
                  <select value={assess.difficulty} onChange={e=>setAssess(a=>({...a,difficulty:e.target.value}))} style={sel}>
                    <option value="adaptive">Adaptive (AI picks)</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:4}}>Time limit (optional)</label>
                  <select value={assess.timeLimit} onChange={e=>setAssess(a=>({...a,timeLimit:+e.target.value}))} style={sel}>
                    <option value={0}>No timer</option>
                    <option value={10}>10 minutes</option>
                    <option value={20}>20 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={45}>45 minutes</option>
                  </select>
                </div>
              </div>
              <div style={{marginTop:12}}>
                <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:6}}>Question types (none selected = all applicable)</label>
                <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                  {Object.keys(QTYPE_LABEL).map(t => {
                    const cur = assess.types || []
                    const on = cur.includes(t)
                    return (
                      <button key={t} onClick={() => {
                        const next = on ? cur.filter(x=>x!==t) : [...cur, t]
                        setAssess(a=>({...a, types: next.length ? next : null}))
                      }} style={{fontSize:'0.75rem',padding:'4px 10px',borderRadius:14,cursor:'pointer',border:'1px solid',
                        borderColor: on ? '#7F77DD' : 'rgba(127,119,221,0.25)',
                        background: on ? '#EEEDFE' : '#fff', color: on ? '#534AB7' : '#8B84B8', fontFamily:'Sora,sans-serif', fontWeight: on?600:500}}>
                        {QTYPE_LABEL[t]}
                      </button>
                    )
                  })}
                </div>
              </div>
              <button onClick={startAssessment} disabled={assess.loading}
                style={{marginTop:18,background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.6rem 1.4rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:8}}>
                {assess.loading ? <Loader2 size={15} className="spin"/> : <Rocket size={15}/>} Generate Assessment
              </button>
            </div>
          )}

          {assess.phase === 'loading' && (
            <div style={{...card,textAlign:'center',padding:'3rem'}}>
              <Loader2 size={30} className="spin" color="#7F77DD"/>
              <p style={{color:'#8B84B8',marginTop:12}}>Generating questions grounded in your saved notes…</p>
            </div>
          )}

          {assess.phase === 'taking' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12,flexWrap:'wrap',gap:8}}>
                <span style={{fontSize:'0.85rem',color:'#6B63A3',fontWeight:600}}>
                  Question {Math.min(Object.keys(assess.answers).length + 1, assess.questions.length)} of {assess.questions.length}
                </span>
                <div style={{display:'flex',gap:12,alignItems:'center'}}>
                  {assess.timeLeft > 0 && (
                    <span style={{fontSize:'0.8rem',fontWeight:700,color: assess.timeLeft < 60 ? '#D4537E' : '#6B63A3',display:'flex',alignItems:'center',gap:5}}>
                      <Timer size={14}/> {Math.floor(assess.timeLeft/60)}:{String(assess.timeLeft%60).padStart(2,'0')}
                    </span>
                  )}
                  <button onClick={() => { if(timerRef.current) clearInterval(timerRef.current); setAssess(a=>({...a,phase:'idle',questions:[],answers:{},timeLeft:0})) }}
                    style={{background:'none',border:'none',color:'#B4ADEC',cursor:'pointer',fontSize:'0.8rem'}}>Quit</button>
                </div>
              </div>
              {assess.questions.map((q, i) => (
                <div key={i} style={{...card,marginBottom:12}}>
                  <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:8,flexWrap:'wrap'}}>
                    <span style={{fontSize:'0.68rem',fontWeight:700,color:'#fff',background:'#7F77DD',padding:'2px 8px',borderRadius:10}}>{QTYPE_LABEL[q.type]||q.type}</span>
                    <span style={{fontSize:'0.72rem',color:'#B4ADEC'}}>~{q.estimated_time||45}s</span>
                    {AUTO_TYPES.has(q.type) ? <span style={{fontSize:'0.68rem',color:'#1D9E75'}}>auto-graded</span> : <span style={{fontSize:'0.68rem',color:'#7F77DD'}}>AI-evaluated</span>}
                  </div>
                  <p style={{color:'#3C3489',fontWeight:600,fontSize:'0.92rem',margin:'0 0 10px',whiteSpace:'pre-wrap'}}>{q.question_text}</p>

                  {(q.type === 'mcq' || q.type === 'truefalse' || q.type === 'assertion_reason') ? (
                    <div style={{display:'flex',flexDirection:'column',gap:6}}>
                      {(q.options||[]).map((opt, oi) => {
                        const sel = assess.answers[i]?.selected === oi
                        return (
                          <button key={oi} onClick={() => setAnswer(i, 'selected', oi)}
                            style={{textAlign:'left',padding:'0.55rem 0.9rem',borderRadius:10,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',
                              border: sel ? '2px solid #7F77DD' : '1px solid rgba(127,119,221,0.2)',
                              background: sel ? '#EEEDFE' : '#fff', color:'#3C3489', fontWeight: sel?600:400}}>
                            {String.fromCharCode(65+oi)}. {opt}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <textarea placeholder={q.type === 'coding' ? 'Write your code / pseudocode here…' : 'Type your answer…'}
                      value={assess.answers[i]?.text_answer || ''}
                      onChange={e => setAnswer(i, 'text_answer', e.target.value)}
                      style={{width:'100%',minHeight: q.type==='long_answer'||q.type==='case' ? 130 : 80,padding:'0.6rem 0.8rem',borderRadius:10,border:'1px solid rgba(127,119,221,0.25)',fontFamily:q.type==='coding'?'monospace':'Sora,sans-serif',fontSize:'0.85rem',resize:'vertical',boxSizing:'border-box'}}/>
                  )}
                </div>
              ))}
              <button onClick={submitAssessment}
                style={{background:'linear-gradient(135deg,#1D9E75,#0F7A55)',color:'#fff',border:'none',borderRadius:12,padding:'0.7rem 1.6rem',fontWeight:700,fontSize:'0.9rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:8}}>
                <Award size={16}/> Submit Assessment
              </button>
            </div>
          )}

          {assess.phase === 'done' && assess.result && (
            <AssessmentResult result={assess.result} questions={assess.questions}
              onRestart={() => setAssess(a=>({...a,phase:'idle',questions:[],answers:{},result:null,timeLeft:0}))}/>
          )}
        </div>
      )}

      {/* ============ TUTOR TAB ============ */}
      {tab === 'tutor' && (
        <div style={{...card,padding:0,display:'flex',flexDirection:'column',height:'62vh'}}>
          <div style={{padding:'0.8rem 1.2rem',borderBottom:'1px solid rgba(127,119,221,0.1)',display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <MessageCircle size={16} color="#7F77DD"/>
            <b style={{color:'#3C3489',fontSize:'0.9rem'}}>AI Tutor — {topic.name}</b>
            <div style={{marginLeft:'auto',display:'flex',gap:5,flexWrap:'wrap'}}>
              {MODES.map(m => (
                <button key={m.key} onClick={() => setChatMode(m.key)}
                  style={{fontSize:'0.7rem',padding:'3px 9px',borderRadius:12,cursor:'pointer',border:'1px solid',fontFamily:'Sora,sans-serif',
                    borderColor: chatMode===m.key ? '#7F77DD' : 'rgba(127,119,221,0.2)',
                    background: chatMode===m.key ? '#EEEDFE' : '#fff', color: chatMode===m.key ? '#534AB7' : '#8B84B8', fontWeight: chatMode===m.key?700:500}}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{flex:1,overflowY:'auto',padding:'1rem 1.2rem',display:'flex',flexDirection:'column',gap:10}}>
            {msgs.length === 0 && !sending && (
              <p style={{color:'#B4ADEC',fontSize:'0.85rem',textAlign:'center',marginTop:30}}>
                Ask anything about {topic.name}. I can explain concepts, give hints, run oral revision or a mock interview — grounded in your saved notes.
              </p>
            )}
            {msgs.map((m, i) => (
              <div key={i} style={{alignSelf: m.role==='user' ? 'flex-end' : 'flex-start',maxWidth:'80%'}}>
                <div style={{padding:'0.6rem 0.9rem',borderRadius:14,fontSize:'0.85rem',lineHeight:1.55,
                  background: m.role==='user' ? 'linear-gradient(135deg,#7F77DD,#534AB7)' : '#F5F4FE',
                  color: m.role==='user' ? '#fff' : '#3C3489',
                  borderTopRightRadius: m.role==='user'?4:14, borderTopLeftRadius: m.role==='user'?14:4,
                  whiteSpace:'pre-wrap',wordBreak:'break-word'}}>
                  {m.content}
                </div>
              </div>
            ))}
            {sending && (
              <div style={{alignSelf:'flex-start'}}>
                <div style={{padding:'0.6rem 0.9rem',borderRadius:14,background:'#F5F4FE',display:'flex',gap:5,alignItems:'center'}}>
                  <span style={{width:6,height:6,borderRadius:'50%',background:'#7F77DD',animation:'bounce 1s infinite'}}/>
                  <span style={{width:6,height:6,borderRadius:'50%',background:'#7F77DD',animation:'bounce 1s 0.15s infinite'}}/>
                  <span style={{width:6,height:6,borderRadius:'50%',background:'#7F77DD',animation:'bounce 1s 0.3s infinite'}}/>
                </div>
              </div>
            )}
            <div ref={chatEnd}/>
          </div>

          <div style={{padding:'0.8rem 1.2rem',borderTop:'1px solid rgba(127,119,221,0.1)',display:'flex',gap:8}}>
            <input value={chatInput} onChange={e=>setChatInput(e.target.value)}
              onKeyDown={e => e.key==='Enter' && !e.shiftKey && (e.preventDefault(), sendChat())}
              placeholder={`Message the tutor (${MODES.find(m=>m.key===chatMode)?.label})…`}
              style={{flex:1,padding:'0.6rem 0.9rem',borderRadius:12,border:'1px solid rgba(127,119,221,0.25)',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',outline:'none'}}/>
            <button onClick={sendChat} disabled={sending || !chatInput.trim()}
              style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:12,width:42,height:42,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <Send size={16}/>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ================= results view =================
function AssessmentResult({ result, questions, onRestart }) {
  const [showAll, setShowAll] = useState(false)
  const score = result.ai_score ?? result.accuracy
  const gradeColor = score == null ? '#7F77DD' : score >= 70 ? '#1D9E75' : score >= 40 ? '#EF9F27' : '#D4537E'
  const typeEntries = Object.entries(result.type_performance || {})

  return (
    <div style={{maxWidth:720}}>
      <div style={{...card,textAlign:'center',padding:'1.6rem',marginBottom:14}}>
        <Award size={36} color={gradeColor} style={{marginBottom:8}}/>
        <h2 style={{margin:'0 0 4px',color:'#3C3489'}}>
          {score != null ? `${Math.round(score)}%` : 'Completed'}
          {result.accuracy != null && result.ai_score != null && result.accuracy !== result.ai_score && (
            <span style={{fontSize:'0.85rem',color:'#8B84B8',fontWeight:500}}> · objective {result.accuracy}%</span>
          )}
        </h2>
        <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:0}}>
          {result.correct}/{result.gradable} questions at ≥70% · attempt #{result.attempt_id}
          {result.total_time ? ` · ${Math.round(result.total_time)}s` : ''}
        </p>
        {result.ai_grading_error && (
          <p style={{color:'#B45309',fontSize:'0.78rem',marginTop:8}}>⚠️ AI grading was unavailable for written answers — those show model answers for self-review.</p>
        )}
      </div>

      {/* per-type performance */}
      {typeEntries.length > 0 && (
        <div style={{...card,marginBottom:14}}>
          <b style={{color:'#3C3489',fontSize:'0.85rem',display:'block',marginBottom:10}}>Performance by question type</b>
          <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
            {typeEntries.map(([t, v]) => (
              <div key={t} style={{flex:'1 1 120px',padding:'8px 12px',borderRadius:10,background:'#F8F7FF',border:'1px solid rgba(127,119,221,0.12)'}}>
                <div style={{fontSize:'0.72rem',color:'#8B84B8'}}>{QTYPE_LABEL[t]||t} · {v.count}q</div>
                <div style={{fontWeight:700,fontSize:'1rem',color: v.avg==null?'#B4ADEC': v.avg>=70?'#1D9E75': v.avg>=40?'#EF9F27':'#D4537E'}}>
                  {v.avg==null ? '—' : `${Math.round(v.avg)}%`}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* recommendations */}
      {(result.recommendations||[]).length > 0 && (
        <div style={{...card,marginBottom:14,background:'#FBFAFF'}}>
          <b style={{color:'#3C3489',fontSize:'0.85rem',display:'block',marginBottom:8}}>Recommendations</b>
          {result.recommendations.map((r,i) => <p key={i} style={{color:'#4A4185',fontSize:'0.83rem',margin:'4px 0'}}>→ {r}</p>)}
        </div>
      )}

      {/* question review */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
        <b style={{color:'#3C3489',fontSize:'0.9rem'}}>Answer review</b>
        <button onClick={() => setShowAll(s => !s)} style={{background:'none',border:'none',color:'#7F77DD',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.8rem'}}>
          {showAll ? 'Show incorrect only' : 'Show all'}
        </button>
      </div>
      {result.results.filter(r => showAll || r.correct === false || (r.score != null && r.score < 70)).map((r, i) => {
        const q = questions[r.index]
        const wrong = r.correct === false || (r.score != null && r.score < 70)
        return (
          <div key={i} style={{...card,marginBottom:10,opacity: wrong ? 1 : 0.75}}>
            <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:6,flexWrap:'wrap'}}>
              <span style={{fontSize:'0.68rem',fontWeight:700,color:'#fff',background: r.correct===true?'#1D9E75':r.correct===false?'#D4537E': r.score!=null&&r.score>=70?'#1D9E75':'#7F77DD',padding:'2px 8px',borderRadius:10}}>
                {r.correct===true?'✓':r.correct===false?'✗': r.score!=null?`${Math.round(r.score)}%`:QTYPE_LABEL[r.type]||r.type}
              </span>
              <span style={{fontSize:'0.72rem',color:'#B4ADEC'}}>{QTYPE_LABEL[r.type]||r.type}</span>
              {r.auto_graded ? <span style={{fontSize:'0.68rem',color:'#6B63A3'}}>auto-graded</span> : <span style={{fontSize:'0.68rem',color:'#7F77DD'}}>AI-evaluated · estimate</span>}
            </div>
            <p style={{color:'#3C3489',fontWeight:600,fontSize:'0.88rem',margin:'0 0 8px',whiteSpace:'pre-wrap'}}>{q?.question_text}</p>
            {r.user_answer != null && r.user_answer !== '' && (
              <div style={{fontSize:'0.82rem',color:'#4A4185',background:'#F8F7FF',borderRadius:10,padding:'8px 12px',lineHeight:1.5,marginBottom:6}}>
                <b>Your answer:</b> {typeof r.user_answer === 'number' ? (q?.options?.[r.user_answer] ?? r.user_answer) : r.user_answer}
              </div>
            )}
            {r.auto_graded === false && (
              <div style={{fontSize:'0.82rem',color:'#4A4185',background:'#F0FBF7',borderRadius:10,padding:'10px 12px',lineHeight:1.5}}>
                {r.feedback && <div style={{marginBottom:6}}><b>AI feedback:</b> {r.feedback}</div>}
                {r.missing && <div style={{marginBottom:6,color:'#8B5A00'}}><b>Missing:</b> {r.missing}</div>}
                <div><b>Model answer:</b> {r.model_answer}</div>
                {r.explanation && <div style={{marginTop:6,opacity:0.85}}><b>Why:</b> {r.explanation}</div>}
              </div>
            )}
            {r.auto_graded && r.correct === false && (
              <div style={{fontSize:'0.8rem',color:'#8B5A00',background:'#FEF3E0',borderRadius:8,padding:'8px 10px'}}>
                <b>Correct: {r.correct_answer ?? (q?.options?.[q?.correct_answer])}</b>{r.explanation ? ` — ${r.explanation}` : ''}
              </div>
            )}
          </div>
        )
      })}
      {result.results.length > 0 && (
        <button onClick={onRestart}
          style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.6rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
          New Assessment
        </button>
      )}
    </div>
  )
}

function Stat({ icon: Icon, label, value, color }) {
  return (
    <div style={{textAlign:'center',minWidth:64}}>
      <Icon size={15} color={color} style={{marginBottom:2}}/>
      <div style={{fontWeight:700,color:'#3C3489',fontSize:'0.95rem'}}>{value}</div>
      <div style={{fontSize:'0.68rem',color:'#8B84B8'}}>{label}</div>
    </div>
  )
}

function NoteBody({ body }) {
  const lines = (body || '').split('\n')
  return (
    <div style={{fontSize:'0.87rem',color:'#4A4185',lineHeight:1.65,whiteSpace:'pre-wrap'}}>
      {lines.map((l, i) => {
        const t = l.trim()
        if (t.startsWith('#')) return <div key={i} style={{fontWeight:700,color:'#3C3489',fontSize:'1rem',margin:'10px 0 4px'}}>{t.replace(/^#+\s*/,'')}</div>
        if (t.startsWith('- ') || t.startsWith('* ')) return <div key={i} style={{paddingLeft:14}}>• {renderInline(t.slice(2))}</div>
        if (/^\d+[\.\)]\s/.test(t)) return <div key={i} style={{paddingLeft:14}}>{renderInline(t)}</div>
        return <div key={i}>{renderInline(l) || ' '}</div>
      })}
    </div>
  )
}
function renderInline(s) {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <b key={i}>{p.slice(2,-2)}</b>
    if (p.startsWith('`') && p.endsWith('`')) return <code key={i} style={{background:'#EEEDFE',padding:'1px 5px',borderRadius:4,fontSize:'0.82em'}}>{p.slice(1,-1)}</code>
    return p
  })
}
const sel = { width:'100%', padding:'0.55rem 0.75rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.85rem', fontFamily:'Sora,sans-serif', background:'#fff', color:'#3C3489' }
