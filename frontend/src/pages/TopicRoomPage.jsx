import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { topicsAPI, tutorAPI } from '../services/api'
import {
  ArrowLeft, Upload, FileText, Trash2, CheckCircle, Rocket,
  MessageCircle, Send, Loader2, ChevronDown, ChevronRight,
  Brain, Clock, Target, RefreshCw, Award, AlertCircle, BookOpen,
} from 'lucide-react'
import toast from 'react-hot-toast'

const card = { background:'#fff', borderRadius:16, padding:'1.2rem 1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const SECTION_ORDER = ['concept','intermediate','advanced','definitions','formulas','cheatsheet','mindmap','examples','mistakes','interview','summary']
const SECTION_ICONS = {
  concept:'📘', intermediate:'🧠', advanced:'🚀', definitions:'📖', formulas:'∑',
  cheatsheet:'⚡', mindmap:'🕸️', examples:'💡', mistakes:'⚠️', interview:'🎯', summary:'📝',
}
const QTYPE_LABEL = { mcq:'MCQ', truefalse:'True/False', fillup:'Fill-up', subjective:'Subjective', case:'Case-based', coding:'Coding', interview:'Interview' }
const MODES = [
  { key:'doubt', label:'Ask Doubt' }, { key:'explain', label:'Explain' },
  { key:'hint', label:'Hint' }, { key:'examples', label:'Examples' },
  { key:'revision', label:'Oral Revision' }, { key:'mock_interview', label:'Mock Interview' },
  { key:'next', label:'What Next?' },
]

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
      toast.success('Study guide generated!')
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

  // ---------- resources ----------
  const upload = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      await topicsAPI.upload(topicId, f)
      toast.success(`Uploaded ${f.name}`)
      load()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Upload failed')
    } finally { e.target.value = '' }
  }

  const delResource = async (rid) => {
    if (!window.confirm('Delete this resource?')) return
    await topicsAPI.deleteResource(topicId, rid).catch(() => toast.error('Delete failed'))
    load()
  }

  // ---------- assessment ----------
  const [assess, setAssess] = useState({ phase: 'idle', questions: [], answers: {}, result: null, count: 8, difficulty: 'adaptive', types: null, loading: false })

  const startAssessment = async () => {
    setAssess(a => ({ ...a, loading: true, phase: 'loading' }))
    try {
      const r = await topicsAPI.createAssessment(topicId, {
        count: assess.count, difficulty: assess.difficulty,
        types: assess.types,
      })
      setAssess(a => ({ ...a, loading: false, phase: 'taking', questions: r.data.questions, answers: {}, result: null }))
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Assessment generation failed')
      setAssess(a => ({ ...a, loading: false, phase: 'idle' }))
    }
  }

  const setAnswer = (i, field, value) =>
    setAssess(a => ({ ...a, answers: { ...a.answers, [i]: { ...a.answers[i], [field]: value } } }))

  const submitAssessment = async () => {
    const answers = assess.questions.map((q, i) => {
      const a = assess.answers[i] || {}
      return {
        question_index: i,
        selected: a.selected ?? null,
        text_answer: a.text_answer || null,
        time_taken: a.time_taken || null,
      }
    })
    try {
      const r = await topicsAPI.submitAssessment(topicId, { questions: assess.questions, answers })
      setAssess(a => ({ ...a, phase: 'done', result: r.data }))
      load()
      toast.success(`Assessment complete — ${r.data.accuracy ?? '—'}% on graded questions`)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Submission failed')
    }
  }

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

  const TABS = [
    { key: 'notes', label: 'Study Notes', icon: BookOpen },
    { key: 'test', label: 'Test Yourself', icon: Rocket },
    { key: 'tutor', label: 'AI Tutor', icon: MessageCircle },
    { key: 'resources', label: `Resources (${topic.resources?.length || 0})`, icon: Upload },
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
            {topic.learning_goal && <span style={{fontSize:'0.72rem',color:'#7F77DD',background:'#EEEDFE',padding:'2px 10px',borderRadius:12,display:'inline-block',marginTop:6}}>{topic.learning_goal}</span>}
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
        <div style={{display:'flex',gap:6,marginTop:16,borderBottom:'1px solid rgba(127,119,221,0.12)',paddingBottom:0}}>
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
              <p style={{color:'#8B84B8',marginTop:10}}>AI is generating your study guide…</p>
            </div>
          )}

          {sections.length === 0 && topic.status !== 'processing' && (
            <div style={{...card,textAlign:'center',padding:'2.5rem'}}>
              <BookOpen size={40} color="#B4ADEC" style={{marginBottom:10}}/>
              <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>No study guide yet</h3>
              <p style={{color:'#8B84B8',fontSize:'0.85rem',margin:'0 0 14px',maxWidth:420,marginLeft:'auto',marginRight:'auto'}}>
                {topic.resources?.length
                  ? 'Your uploaded material is indexed. Generate structured notes: concept explanations, formulas, cheat sheet, mind map, interview questions & more.'
                  : 'Upload learning material (PDF/DOCX/TXT) in the Resources tab, or add a description — then generate AI study notes.'}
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
                <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:0}}>{sections.length} sections · grounded in your uploaded material</p>
                <div style={{display:'flex',gap:8}}>
                  <button onClick={generateNotes} disabled={generatingNotes}
                    style={{background:'#fff',border:'1px solid rgba(127,119,221,0.3)',color:'#534AB7',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    {generatingNotes ? <Loader2 size={13} className="spin"/> : <RefreshCw size={13}/>} Regenerate
                  </button>
                  <button onClick={markRevised} disabled={revised}
                    style={{background: revised ? '#E1F5EE' : 'linear-gradient(135deg,#1D9E75,#0F7A55)',color:'#fff',border:'none',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,fontSize:'0.8rem',cursor: revised?'default':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                    <CheckCircle size={14}/>{revised ? 'Revised ✓' : 'Mark as Revised'}
                  </button>
                </div>
              </div>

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

      {/* ============ TEST YOURSELF TAB ============ */}
      {tab === 'test' && (
        <div>
          {assess.phase === 'idle' && (
            <div style={{...card,maxWidth:560}}>
              <h3 style={{margin:'0 0 4px',color:'#3C3489',display:'flex',alignItems:'center',gap:8}}><Rocket size={18} color="#7F77DD"/> Test Yourself</h3>
              <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:'0 0 16px'}}>
                AI generates a mixed assessment from your notes + uploads + performance. MCQ & True/False auto-grade; other types show model answers for self-review.
              </p>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div>
                  <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:4}}>Questions</label>
                  <select value={assess.count} onChange={e=>setAssess(a=>({...a,count:+e.target.value}))} style={sel}>
                    {[5,8,10,15].map(n=><option key={n} value={n}>{n} questions</option>)}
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
              </div>
              <div style={{marginTop:12}}>
                <label style={{fontSize:'0.78rem',color:'#6B63A3',display:'block',marginBottom:6}}>Question types (none = all)</label>
                <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                  {Object.keys(QTYPE_LABEL).map(t => {
                    const on = (assess.types || []).includes(t)
                    return (
                      <button key={t} onClick={() => {
                        const cur = assess.types || []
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
              <p style={{color:'#8B84B8',marginTop:12}}>Generating questions grounded in your material…</p>
            </div>
          )}

          {assess.phase === 'taking' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
                <span style={{fontSize:'0.85rem',color:'#6B63A3',fontWeight:600}}>
                  Question {Object.keys(assess.answers).length + 1} of {assess.questions.length}
                </span>
                <button onClick={() => setAssess(a=>({...a,phase:'idle',questions:[],answers:{}}))}
                  style={{background:'none',border:'none',color:'#B4ADEC',cursor:'pointer',fontSize:'0.8rem'}}>Quit</button>
              </div>
              {assess.questions.map((q, i) => (
                <div key={i} style={{...card,marginBottom:12}}>
                  <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:8}}>
                    <span style={{fontSize:'0.68rem',fontWeight:700,color:'#fff',background:'#7F77DD',padding:'2px 8px',borderRadius:10}}>{QTYPE_LABEL[q.type]||q.type}</span>
                    <span style={{fontSize:'0.72rem',color:'#B4ADEC'}}>~{q.estimated_time||45}s</span>
                  </div>
                  <p style={{color:'#3C3489',fontWeight:600,fontSize:'0.92rem',margin:'0 0 10px',whiteSpace:'pre-wrap'}}>{q.question_text}</p>

                  {(q.type === 'mcq' || q.type === 'truefalse') ? (
                    <div style={{display:'flex',flexDirection:'column',gap:6}}>
                      {q.options.map((opt, oi) => {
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
                    <textarea placeholder="Type your answer…" value={assess.answers[i]?.text_answer || ''}
                      onChange={e => setAnswer(i, 'text_answer', e.target.value)}
                      style={{width:'100%',minHeight:80,padding:'0.6rem 0.8rem',borderRadius:10,border:'1px solid rgba(127,119,221,0.25)',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',resize:'vertical',boxSizing:'border-box'}}/>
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
            <div style={{maxWidth:640}}>
              <div style={{...card,textAlign:'center',padding:'1.6rem',marginBottom:14}}>
                <Award size={36} color="#EF9F27" style={{marginBottom:8}}/>
                <h2 style={{margin:'0 0 4px',color:'#3C3489'}}>{assess.result.accuracy != null ? `${assess.result.accuracy}%` : 'Self-graded'} accuracy</h2>
                <p style={{color:'#8B84B8',fontSize:'0.82rem',margin:0}}>
                  {assess.result.correct}/{assess.result.gradable} auto-graded correct · mastery now {Math.round(assess.result.mastery?.score||0)}%
                </p>
              </div>
              {assess.result.results.map((r, i) => {
                const q = assess.questions[r.index]
                return (
                  <div key={i} style={{...card,marginBottom:10}}>
                    <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:6}}>
                      <span style={{fontSize:'0.68rem',fontWeight:700,color:'#fff',background: r.correct===true?'#1D9E75':r.correct===false?'#D4537E':'#7F77DD',padding:'2px 8px',borderRadius:10}}>
                        {r.correct===true?'✓':r.correct===false?'✗':QTYPE_LABEL[r.type]||r.type}
                      </span>
                      <span style={{fontSize:'0.72rem',color:'#B4ADEC'}}>{r.auto_graded?'auto-graded':'self-review'}</span>
                    </div>
                    <p style={{color:'#3C3489',fontWeight:600,fontSize:'0.88rem',margin:'0 0 8px'}}>{q.question_text}</p>
                    {r.auto_graded === false && (
                      <div style={{fontSize:'0.82rem',color:'#4A4185',background:'#F8F7FF',borderRadius:10,padding:'10px 12px',lineHeight:1.5}}>
                        <div><b>Model answer:</b> {r.model_answer}</div>
                        {r.explanation && <div style={{marginTop:6}}><b>Why:</b> {r.explanation}</div>}
                        {r.user_answer && <div style={{marginTop:6,opacity:0.8}}><b>Your answer:</b> {r.user_answer}</div>}
                      </div>
                    )}
                    {r.auto_graded && r.correct === false && q.explanation && (
                      <div style={{fontSize:'0.8rem',color:'#8B5A00',background:'#FEF3E0',borderRadius:8,padding:'8px 10px'}}>
                        <b>Correct: {q.options?.[q.correct_answer]}</b> — {q.explanation}
                      </div>
                    )}
                  </div>
                )
              })}
              <button onClick={() => setAssess(a=>({...a,phase:'idle',questions:[],answers:{},result:null}))}
                style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.6rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                New Assessment
              </button>
            </div>
          )}
        </div>
      )}

      {/* ============ TUTOR TAB ============ */}
      {tab === 'tutor' && (
        <div style={{...card,padding:0,display:'flex',flexDirection:'column',height:'62vh'}}>
          <div style={{padding:'0.8rem 1.2rem',borderBottom:'1px solid rgba(127,119,221,0.1)',display:'flex',alignItems:'center',gap:8}}>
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
                Ask anything about {topic.name}. I can explain concepts, give hints, run oral revision or a mock interview — grounded in your notes.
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

      {/* ============ RESOURCES TAB ============ */}
      {tab === 'resources' && (
        <div>
          <input ref={fileRef} type="file" accept=".pdf,.docx,.pptx,.txt,.md" style={{display:'none'}} onChange={upload}/>
          <div style={{...card,display:'flex',alignItems:'center',gap:14,marginBottom:14,flexWrap:'wrap'}}>
            <Upload size={22} color="#7F77DD"/>
            <div style={{flex:1,minWidth:200}}>
              <b style={{color:'#3C3489',fontSize:'0.9rem'}}>Upload learning material</b>
              <p style={{color:'#8B84B8',fontSize:'0.78rem',margin:'2px 0 0'}}>PDF, DOCX, PPTX, TXT or MD — up to 15 MB. Text is extracted for AI notes, tests & tutor.</p>
            </div>
            <button onClick={() => fileRef.current?.click()}
              style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1.1rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.83rem'}}>
              Choose File
            </button>
          </div>

          {(topic.resources||[]).length === 0 && (
            <p style={{color:'#B4ADEC',fontSize:'0.85rem',textAlign:'center',padding:'1rem'}}>No files yet — upload notes, papers or slides to ground the AI.</p>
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
  // minimal markdown-ish renderer: headings, bullets, bold, line breaks
  const lines = (body || '').split('\n')
  return (
    <div style={{fontSize:'0.87rem',color:'#4A4185',lineHeight:1.65,whiteSpace:'pre-wrap'}}>
      {lines.map((l, i) => {
        const t = l.trim()
        if (t.startsWith('#')) return <div key={i} style={{fontWeight:700,color:'#3C3489',fontSize:'1rem',margin:'10px 0 4px'}}>{t.replace(/^#+\s*/,'')}</div>
        if (t.startsWith('- ') || t.startsWith('* ')) return <div key={i} style={{paddingLeft:14}}>• {renderInline(t.slice(2))}</div>
        return <div key={i}>{renderInline(l) || ' '}</div>
      })}
    </div>
  )
}
function renderInline(s) {
  // **bold** and `code`
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <b key={i}>{p.slice(2,-2)}</b>
    if (p.startsWith('`') && p.endsWith('`')) return <code key={i} style={{background:'#EEEDFE',padding:'1px 5px',borderRadius:4,fontSize:'0.82em'}}>{p.slice(1,-1)}</code>
    return p
  })
}
const sel = { width:'100%', padding:'0.55rem 0.75rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.85rem', fontFamily:'Sora,sans-serif', background:'#fff', color:'#3C3489' }
