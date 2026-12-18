import { useState, useEffect, useRef } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { quizAPI, phi3API } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { Card, Button, ProgressRing, Badge } from '../components/ui'
import { QuizAssistant, AchievementArt, AiSpark } from '../components/illustrations'
import MarkdownMath from '../components/MarkdownMath'
import {
  Clock, Lightbulb, ChevronRight, Zap, Sparkles, CheckCircle, XCircle,
  BookOpen, Flame, LogOut, Target, Compass,
} from 'lucide-react'

const DIFF_STYLE = {
  easy:   { bg:'var(--success-tint)', color:'var(--success-deep)' },
  medium: { bg:'var(--warning-tint)', color:'var(--warning)' },
  hard:   { bg:'var(--error-tint)',   color:'var(--error)' },
  auto:   { bg:'var(--lavender)',     color:'var(--primary)' },
}
const QUIZ_TYPES = [
  { key:'adaptive_mix', label:'Adaptive Mix' },
  { key:'conceptual',   label:'Conceptual' },
  { key:'application',  label:'Application' },
  { key:'quick_recall', label:'Quick Recall' },
]
const LETTERS = ['A','B','C','D']
const SETUP_INITIAL = { topic:'', subtopic:'', quizType:'adaptive_mix', difficulty:'auto', count:5, showTimer:true }

const fieldInput = {
  width:'100%', padding:'11px 14px', borderRadius:12,
  border:'1.5px solid var(--border)', fontSize:'0.88rem',
  fontFamily:'Inter,sans-serif', color:'var(--text)', outline:'none', background:'var(--surface)',
}

export default function QuizPage() {
  const { user, updateUser, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [phase, setPhase] = useState('setup')   // setup | quiz | results
  const [setup, setSetup] = useState(SETUP_INITIAL)
  const [session, setSession] = useState(null)
  const [qIndex, setQIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [answered, setAnswered] = useState(false)
  const [result, setResult] = useState(null)
  const [confidence, setConfidence] = useState('fairly_sure')
  const [hintShown, setHintShown] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [timer, setTimer] = useState(0)
  const [sessionResults, setSessionResults] = useState([])
  const [aiStatus, setAiStatus] = useState(null)
  const timerRef = useRef(null)
  const startRef = useRef(Date.now())

  useEffect(() => {
    refreshUser().catch(() => null)
    phi3API.getStatus().then(r => setAiStatus(r.data)).catch(() => {})
    const qSubj = searchParams.get('subject')
    if (qSubj) {
      setSetup(s => ({ ...s, topic: qSubj }))
    } else if (user?.focus_subjects?.length > 0) {
      setSetup(s => ({ ...s, topic: s.topic || user.focus_subjects[0] }))
    }
  }, [searchParams, refreshUser])

  useEffect(() => {
    if (phase === 'quiz' && !answered && setup.showTimer) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [phase, answered, qIndex, setup.showTimer])

  const startQuiz = async () => {
    if (!setup.topic.trim()) { toast.error('Please enter or select a subject'); return }
    setGenerating(true)
    const typeLabel = QUIZ_TYPES.find(t => t.key === setup.quizType)?.label
    const combinedSubtopic = setup.subtopic.trim()
      || (setup.quizType !== 'adaptive_mix' ? `${typeLabel} focus` : '')
    try {
      const res = await phi3API.generate({
        topic: setup.topic.trim(),
        subtopic: combinedSubtopic,
        difficulty: setup.difficulty,
        count: Number(setup.count),
      })
      if (!res.data.questions?.length) throw new Error('No questions returned')
      setSession(res.data)
      setQIndex(0)
      setSessionResults([])
      setSelected(null); setAnswered(false); setResult(null)
      setHintShown(false); setTimer(0)
      startRef.current = Date.now()
      setPhase('quiz')
      toast.success(`${res.data.questions.length} questions ready!`)
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to generate quiz'
      toast.error(msg)
    } finally { setGenerating(false) }
  }

  const submitAnswer = async () => {
    if (selected === null || submitting || !session) return
    setSubmitting(true)
    const responseTime = (Date.now() - startRef.current) / 1000
    const q = session.questions[qIndex]
    try {
      const res = await quizAPI.submit({
        session_id: session.session_id,
        question_id: q.id,
        selected_answer: selected,
        response_time: responseTime,
        confidence,
        hint_used: hintShown,
      })
      setResult(res.data)
      setAnswered(true)
      setSessionResults(prev => [...prev, { correct: res.data.correct, q, selected, result: res.data }])
      if (res.data.user) {
        try { updateUser(res.data.user) } catch {}
        if (res.data.correct) toast.success(`+${res.data.xp_earned || 0} XP`, { duration: 1200 })
      } else {
        const earned = res.data.xp_earned || 0
        if (earned) {
          try {
            const newXp = (user?.xp || 0) + earned
            const newLevel = Math.floor(newXp / 500) + 1
            updateUser({ xp: newXp, level: newLevel })
          } catch {}
        }
        if (res.data.correct) toast.success(`+${earned} XP`, { duration: 1200 })
      }
    } catch { toast.error('Submit failed') }
    finally { setSubmitting(false) }
  }

  const nextQuestion = () => {
    const next = qIndex + 1
    if (next >= session.questions.length) {
      setPhase('results')
    } else {
      setQIndex(next)
      setSelected(null); setAnswered(false); setResult(null)
      setHintShown(false); setTimer(0)
      startRef.current = Date.now()
    }
  }

  const resetSetup = () => {
    setPhase('setup')
    setSession(null); setQIndex(0); setSessionResults([])
    setSetup(s => ({ ...s, topic: user?.focus_subjects?.[0] || '', subtopic: '' }))
  }

  const formatTime = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

  // ── SETUP PHASE ──────────────────────────────────
  if (phase === 'setup') {
    return (
      <div style={{ maxWidth:740, margin:'0 auto' }}>
        <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}>
          <div className="soft-card" style={{
            display:'grid', gridTemplateColumns:'auto minmax(0,1fr)', gap:18, alignItems:'center',
            padding:'1.25rem 1.5rem', marginBottom:'1.25rem',
            background:'linear-gradient(120deg, var(--lavender) 0%, var(--info-tint) 100%)',
          }}>
            <QuizAssistant width={132} height={108}/>
            <div>
              <Badge tone="lavender" style={{ marginBottom:6 }}>Adaptive Assessment</Badge>
              <h1 style={{ fontSize:'1.6rem', fontWeight:800, color:'var(--text)', fontFamily:"'Plus Jakarta Sans',sans-serif", margin:0 }}>AI Quiz</h1>
              <p style={{ color:'var(--text-muted)', fontSize:'0.88rem', margin:'4px 0 0', lineHeight:1.5 }}>
                Configure your session below. Questions adapt to your mastery so you stay challenged without burnout.
              </p>
            </div>
          </div>

          {aiStatus && (
            <div style={{
              padding:'10px 14px', borderRadius:14, marginBottom:'1.1rem',
              fontSize:'0.79rem', display:'flex', gap:8, alignItems:'center',
              background: aiStatus.available ? 'var(--success-tint)' : 'var(--warning-tint)',
              border: `1px solid ${aiStatus.available ? 'var(--success-soft)' : 'var(--warning-soft)'}`,
              color: aiStatus.available ? 'var(--success-deep)' : 'var(--warning)',
            }}>
              <Sparkles size={14} style={{ flexShrink:0 }}/>
              <div>
                {aiStatus.available
                  ? <strong>AI Question Generator Ready</strong>
                  : <span><strong>Template mode active</strong> — configure an AI key in backend/.env for dynamic AI generation.</span>}
              </div>
            </div>
          )}

          <Card style={{ padding:'1.6rem', background:'linear-gradient(180deg, var(--lavender), var(--surface) 38%)' }}>
            {/* Subject selector */}
            <div style={{ marginBottom:'1.1rem' }}>
              <label style={{ display:'block', fontSize:'0.8rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Subject</label>
              <input value={setup.topic} onChange={e=>setSetup(s=>({...s,topic:e.target.value}))}
                placeholder="e.g. Mathematics, Computer Science, Biology..."
                style={fieldInput}/>
              {user?.focus_subjects?.length > 0 && (
                <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:8 }}>
                  {user.focus_subjects.map(s => (
                    <button key={s} onClick={()=>setSetup(p=>({...p,topic:s}))}
                      style={{
                        padding:'4px 12px', borderRadius:999,
                        border:`1px solid ${setup.topic===s ? 'var(--primary)' : 'var(--border)'}`,
                        background: setup.topic===s ? 'var(--lavender)' : 'var(--surface)',
                        color: setup.topic===s ? 'var(--primary)' : 'var(--text-muted)',
                        fontSize:'0.74rem', fontWeight: setup.topic===s ? 700 : 500, cursor:'pointer',
                      }}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Topic selector */}
            <div style={{ marginBottom:'1.1rem' }}>
              <label style={{ display:'block', fontSize:'0.8rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Topic (optional)</label>
              <input value={setup.subtopic} onChange={e=>setSetup(s=>({...s,subtopic:e.target.value}))}
                placeholder="e.g. Dynamic Programming, Quadratic Equations, Cell Division..."
                style={fieldInput}/>
            </div>

            {/* Quiz Type */}
            <div style={{ marginBottom:'1.15rem' }}>
              <label style={{ display:'block', fontSize:'0.8rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Quiz type</label>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(120px, 1fr))', gap:8 }}>
                {QUIZ_TYPES.map(qt => {
                  const active = setup.quizType === qt.key
                  return (
                    <button key={qt.key} onClick={() => setSetup(s => ({ ...s, quizType: qt.key }))}
                      style={{
                        padding:'9px 10px', borderRadius:12, cursor:'pointer', fontSize:'0.8rem',
                        border:`1.5px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                        background: active ? 'var(--lavender)' : 'var(--surface)',
                        color: active ? 'var(--primary)' : 'var(--text-muted)',
                        fontWeight: active ? 700 : 500,
                      }}>
                      {qt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Difficulty + Questions */}
            <div className="grid-2-eq" style={{ marginBottom:'1.2rem' }}>
              <div>
                <label style={{ display:'block', fontSize:'0.8rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Difficulty</label>
                <div style={{ display:'flex', gap:6 }}>
                  {['auto','easy','medium','hard'].map(d => (
                    <button key={d} onClick={()=>setSetup(s=>({...s,difficulty:d}))}
                      style={{
                        flex:1, padding:'9px 4px', borderRadius:12,
                        border:`1.5px solid ${setup.difficulty===d ? DIFF_STYLE[d].color : 'var(--border)'}`,
                        background: setup.difficulty===d ? DIFF_STYLE[d].bg : 'var(--surface)',
                        color: setup.difficulty===d ? DIFF_STYLE[d].color : 'var(--text-muted)',
                        fontSize:'0.74rem', fontWeight: setup.difficulty===d ? 700 : 500,
                        cursor:'pointer', textTransform:'capitalize', whiteSpace:'nowrap',
                      }}>
                      {d==='auto' ? 'Adaptive' : d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ display:'block', fontSize:'0.8rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Number of questions</label>
                <div style={{ display:'flex', gap:6 }}>
                  {[5,10,15,20].map(n => (
                    <button key={n} onClick={()=>setSetup(s=>({...s,count:n}))}
                      style={{
                        flex:1, padding:'9px 4px', borderRadius:12,
                        border:`1.5px solid ${setup.count===n ? 'var(--primary)' : 'var(--border)'}`,
                        background: setup.count===n ? 'var(--lavender)' : 'var(--surface)',
                        color: setup.count===n ? 'var(--primary)' : 'var(--text-muted)',
                        fontSize:'0.82rem', fontWeight: setup.count===n ? 700 : 500, cursor:'pointer',
                      }}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Adaptive indicator & optional timer */}
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap', padding:'10px 14px', borderRadius:14, background:'var(--info-tint)', marginBottom:'1.25rem' }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:'0.8rem', color:'var(--info-deep, #2E6FA8)', fontWeight:650 }}>
                <AiSpark width={28} height={28}/>
                Adaptive difficulty {setup.difficulty === 'auto' ? 'automatically calibrates to your accuracy' : `fixed to ${setup.difficulty}`}
              </div>
              <label style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:'0.78rem', color:'var(--text-soft)', cursor:'pointer', fontWeight:600 }}>
                <input type="checkbox" checked={setup.showTimer} onChange={e => setSetup(s => ({ ...s, showTimer: e.target.checked }))} style={{ accentColor:'var(--primary)' }}/>
                Show timer
              </label>
            </div>

            <Button onClick={startQuiz} disabled={generating || !setup.topic.trim()} size="lg" style={{ width:'100%' }}>
              {generating ? (
                <><div style={{ width:16, height:16, border:'2px solid rgba(255,255,255,0.35)', borderTopColor:'#fff', borderRadius:'50%', animation:'spin 0.8s linear infinite' }}/> Generating {setup.count} questions…</>
              ) : (
                <><Sparkles size={16}/> Start Quiz</>
              )}
            </Button>

            {generating && (
              <div style={{ marginTop:10, background:'var(--lavender)', borderRadius:10, padding:'9px 14px', fontSize:'0.76rem', color:'var(--primary)', textAlign:'center' }}>
                Preparing {setup.count} unique {setup.difficulty==='auto'?'adaptive':setup.difficulty} {setup.topic} questions…
              </div>
            )}
          </Card>
        </motion.div>
      </div>
    )
  }

  // ── RESULTS PHASE ──────────────────────────────────
  if (phase === 'results') {
    const score = sessionResults.filter(r=>r.correct).length
    const pct = Math.round(score / Math.max(1, sessionResults.length) * 100)
    const xpEarned = sessionResults.reduce((a,r)=>a+(r.result?.xp_earned||0),0)
    const strong = [...new Set(sessionResults.filter(r=>r.correct).map(r => r.q.subtopic || r.q.topic).filter(Boolean))]
    const weak = [...new Set(sessionResults.filter(r=>!r.correct).map(r => r.q.subtopic || r.q.topic).filter(Boolean))]
    const masteryDelta = pct >= 75 ? '+Mastery boosted' : pct >= 50 ? 'Steady progress' : 'Needs revision'

    return (
      <div style={{ maxWidth:720, margin:'0 auto' }}>
        <motion.div initial={{ opacity:0, scale:0.98 }} animate={{ opacity:1, scale:1 }}>
          <Card style={{ padding:'1.8rem', textAlign:'center', marginBottom:'1.15rem', background:'linear-gradient(155deg, var(--success-tint), var(--surface) 48%, var(--lavender))' }}>
            <AchievementArt width={148} height={126}/>
            <h1 style={{ fontSize:'1.5rem', fontWeight:800, fontFamily:"'Plus Jakarta Sans',sans-serif", margin:'4px 0 0' }}>
              {pct>=70 ? 'Strong session!' : 'Quiz complete'}
            </h1>
            <div style={{ fontSize:'0.88rem', color:'var(--text-muted)', marginTop:4 }}>{session?.topic}{session?.subtopic ? ` — ${session.subtopic}` : ''}</div>

            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:28, margin:'1.25rem 0', flexWrap:'wrap' }}>
              <ProgressRing value={pct} size={112} stroke={10} color="var(--success)" track="var(--success-tint)">
                <span style={{ fontSize:'1.55rem', fontWeight:800, color:'var(--text)' }}>{pct}%</span>
              </ProgressRing>
              <div style={{ textAlign:'left', display:'flex', flexDirection:'column', gap:5 }}>
                <div style={{ fontSize:'0.78rem', color:'var(--text-muted)' }}>Accuracy score</div>
                <div style={{ fontSize:'1.35rem', fontWeight:800 }}>{score}/{sessionResults.length} correct</div>
                <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                  <Badge tone="warning" style={{ background:'#FFF8E1', color:'#A86A00' }}>+{xpEarned} XP</Badge>
                  <Badge tone={pct >= 70 ? 'success' : 'primary'}>{masteryDelta}</Badge>
                </div>
              </div>
            </div>

            <div className="grid-2-eq" style={{ textAlign:'left', marginBottom:12 }}>
              <div style={{ background:'var(--success-tint)', borderRadius:14, padding:'12px 14px' }}>
                <div style={{ fontSize:'0.73rem', fontWeight:700, color:'var(--success-deep)' }}>Strong topics</div>
                <div style={{ fontSize:'0.84rem', marginTop:4, color:'var(--text)' }}>{strong.length ? strong.join(', ') : 'Keep practicing to build strong concepts'}</div>
              </div>
              <div style={{ background:'var(--warning-tint)', borderRadius:14, padding:'12px 14px' }}>
                <div style={{ fontSize:'0.73rem', fontWeight:700, color:'var(--warning)' }}>Topics to review</div>
                <div style={{ fontSize:'0.84rem', marginTop:4, color:'var(--text)' }}>{weak.length ? weak.join(', ') : 'No weak spots in this quiz'}</div>
              </div>
            </div>

            <div style={{ background:'var(--lavender)', borderRadius:14, padding:'12px 14px', textAlign:'left', display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
              <div>
                <div style={{ fontSize:'0.73rem', fontWeight:700, color:'var(--primary)' }}>Recommended next step</div>
                <div style={{ fontSize:'0.84rem', color:'var(--text-soft)', marginTop:2 }}>
                  {weak.length
                    ? `Open Study Rooms to revisit ${weak[0]}, then retry a targeted quiz.`
                    : `Great retention! Step up difficulty or explore a new topic in ${session?.topic}.`}
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => navigate('/rooms')}><BookOpen size={14}/> Study Rooms</Button>
            </div>
          </Card>

          <Card style={{ marginBottom:'1rem' }}>
            <div style={{ fontSize:'0.9rem', fontWeight:700, color:'var(--text)', marginBottom:'0.85rem' }}>Question Breakdown</div>
            {sessionResults.map((r,i)=>(
              <div key={i} style={{ display:'flex', gap:10, padding:'10px 0', borderBottom: i === sessionResults.length - 1 ? 'none' : '1px solid var(--border)' }}>
                <div style={{ width:24, height:24, borderRadius:'50%', background:r.correct?'var(--success)':'var(--error)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  {r.correct ? <CheckCircle size={14} color="#fff"/> : <XCircle size={14} color="#fff"/>}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:'0.82rem', color:'var(--text)', lineHeight:1.45 }}>{r.q.question_text}</div>
                  {!r.correct && <div style={{ fontSize:'0.75rem', color:'var(--success-deep)', marginTop:3, fontWeight:600 }}>Correct answer: {r.q.options[r.q.correct_answer]}</div>}
                </div>
              </div>
            ))}
          </Card>

          <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
            <Button onClick={resetSetup} style={{ flex:1 }}>New Quiz</Button>
            <Button variant="secondary" onClick={()=>{setPhase('setup');setSetup(s=>({...s,topic:session?.topic||s.topic}))}} style={{ flex:1 }}>Retry Same Topic</Button>
          </div>
        </motion.div>
      </div>
    )
  }

  // ── QUIZ PHASE ──────────────────────────────────
  const q = session.questions[qIndex]
  const ds = DIFF_STYLE[q.difficulty] || DIFF_STYLE.medium
  const progress = ((qIndex + (answered ? 1 : 0)) / session.questions.length) * 100
  const conceptEvaluated = q.subtopic || q.tags?.[0] || q.topic || session.topic

  return (
    <div className="quiz-layout">
      <div>
        {/* Quiz top bar */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.8rem', gap:10, flexWrap:'wrap' }}>
          <div>
            <h1 style={{ fontWeight:800, fontSize:'1.15rem', color:'var(--text)', margin:0 }}>{session.topic}{session.subtopic ? ` — ${session.subtopic}` : ''}</h1>
            <p style={{ fontSize:'0.78rem', color:'var(--text-muted)', margin:'2px 0 0' }}>Question {qIndex+1} of {session.questions.length}</p>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <span style={{ padding:'4px 12px', borderRadius:999, fontSize:'0.73rem', fontWeight:700, background:ds.bg, color:ds.color, textTransform:'capitalize' }}>{q.difficulty}</span>
            <Button size="sm" variant="secondary" onClick={resetSetup}>
              <LogOut size={13}/> Exit Quiz
            </Button>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ height:6, background:'var(--surface-alt)', borderRadius:99, marginBottom:'0.9rem', overflow:'hidden' }}>
          <div style={{ width:`${progress}%`, height:'100%', background:'linear-gradient(90deg,var(--primary),var(--secondary))', borderRadius:99, transition:'width 0.4s ease' }}/>
        </div>

        {/* Optional timer + step dots */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.9rem' }}>
          {setup.showTimer ? (
            <div style={{ display:'flex', alignItems:'center', gap:5, fontSize:'0.82rem', fontWeight:650, color: timer > (q.estimated_time||30) ? 'var(--error)' : 'var(--text-muted)' }}>
              <Clock size={14}/> {formatTime(timer)}
            </div>
          ) : <div/>}
          <div style={{ display:'flex', gap:6 }}>
            {session.questions.map((_,i)=>(
              <div key={i} style={{ width:9, height:9, borderRadius:'50%', background:
                i<qIndex ? (sessionResults[i]?.correct ? 'var(--success)' : 'var(--error)') :
                i===qIndex ? 'var(--primary)' : 'var(--surface-alt)' }}/>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={qIndex} initial={{ opacity:0, x:18 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-18 }} transition={{ duration:0.18 }}>
            {/* Question card */}
            <Card style={{ padding:'1.6rem', marginBottom:'1rem' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                <span style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--primary)', textTransform:'uppercase', letterSpacing:'0.05em' }}>Question {qIndex+1}</span>
                {q.ai_generated && (
                  <Badge tone="lavender"><Zap size={10}/> AI Generated</Badge>
                )}
              </div>
              <div style={{ fontSize:'1.03rem', fontWeight:550, color:'var(--text)', lineHeight:1.65 }}>{q.question_text}</div>
            </Card>

            {/* Answer option cards */}
            <div style={{ display:'flex', flexDirection:'column', gap:10, marginBottom:'1rem' }}>
              {q.options?.map((opt,i)=>{
                let bg='var(--surface)', border='var(--border)', color='var(--text)'
                let badgeBg='var(--surface-alt)', badgeColor='var(--text-muted)'
                if (answered) {
                  if (i===q.correct_answer) {
                    bg='var(--success-tint)'; border='var(--success)'; color='var(--success-deep)'
                    badgeBg='var(--success)'; badgeColor='#fff'
                  } else if (i===selected && !result?.correct) {
                    bg='var(--error-tint)'; border='var(--error)'; color='var(--error)'
                    badgeBg='var(--error)'; badgeColor='#fff'
                  }
                } else if (i===selected) {
                  bg='var(--lavender)'; border='var(--primary)'; color='var(--primary)'
                  badgeBg='var(--primary)'; badgeColor='#fff'
                }
                return (
                  <motion.button type="button" key={i} whileHover={!answered?{y:-1}:{}} onClick={()=>!answered&&setSelected(i)}
                    style={{
                      display:'flex', alignItems:'center', gap:12, padding:'14px 16px', borderRadius:16,
                      border:`1.5px solid ${border}`, background:bg, color, cursor:answered?'default':'pointer',
                      transition:'all 0.15s', textAlign:'left', width:'100%', boxShadow:'var(--shadow-card)',
                    }}>
                    <div style={{ width:30, height:30, borderRadius:10, background:badgeBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'0.75rem', fontWeight:700, color:badgeColor, flexShrink:0 }}>
                      {LETTERS[i]}
                    </div>
                    <span style={{ fontSize:'0.9rem', lineHeight:1.45, flex:1, fontWeight: i===selected ? 600 : 450 }}>{opt}</span>
                    {answered && i===q.correct_answer && <CheckCircle size={17} color="var(--success-deep)"/>}
                    {answered && i===selected && !result?.correct && <XCircle size={17} color="var(--error)"/>}
                  </motion.button>
                )
              })}
            </div>

            {!answered && (
              <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:'1rem', flexWrap:'wrap' }}>
                <span style={{ fontSize:'0.76rem', color:'var(--text-muted)', fontWeight:600 }}>Confidence:</span>
                {['not_sure','fairly_sure','very_sure'].map(c=>(
                  <button key={c} onClick={()=>setConfidence(c)} style={{
                    padding:'4px 12px', borderRadius:999,
                    border:`1px solid ${confidence===c ? 'var(--primary)' : 'var(--border)'}`,
                    background: confidence===c ? 'var(--lavender)' : 'var(--surface)',
                    color: confidence===c ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize:'0.73rem', fontWeight: confidence===c ? 650 : 500, cursor:'pointer',
                  }}>
                    {c.replace('_',' ')}
                  </button>
                ))}
              </div>
            )}

            {/* AI Feedback Component */}
            {answered && result && (
              <motion.div initial={{ opacity:0, y:6 }} animate={{ opacity:1, y:0 }}
                className="soft-card"
                style={{
                  background: result.correct ? 'var(--success-tint)' : 'var(--error-tint)',
                  border:`1px solid ${result.correct ? 'var(--success-soft)' : 'var(--error-soft)'}`,
                  padding:'16px 18px', marginBottom:'1rem',
                }}>
                <div style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
                  {result.correct ? <CheckCircle size={20} color="var(--success-deep)" style={{ flexShrink:0, marginTop:2 }}/> : <XCircle size={20} color="var(--error)" style={{ flexShrink:0, marginTop:2 }}/>}
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:6 }}>
                      <span style={{ fontSize:'0.9rem', fontWeight:700, color:'var(--text)' }}>
                        {result.correct ? `Correct! +${result.xp_earned} XP` : 'Not quite — review the explanation'}
                      </span>
                      {result.streak > 1 && <Badge tone="warning"><Flame size={10}/> {result.streak} streak</Badge>}
                    </div>
                    <div style={{ fontSize:'0.84rem', color:'var(--text-soft)', lineHeight:1.6, marginBottom:10 }}>
                      <MarkdownMath content={result.explanation}/>
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))', gap:8 }}>
                      <div style={{ padding:'8px 10px', borderRadius:10, background:'var(--surface)', fontSize:'0.76rem' }}>
                        <div style={{ color:'var(--text-muted)', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}><Target size={11} color="var(--primary)"/> Concept evaluated</div>
                        <div style={{ fontWeight:700, color:'var(--text)', marginTop:2 }}>{conceptEvaluated}</div>
                      </div>
                      <div style={{ padding:'8px 10px', borderRadius:10, background:'var(--surface)', fontSize:'0.76rem' }}>
                        <div style={{ color:'var(--text-muted)', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}><Compass size={11} color="var(--secondary-deep)"/> Suggested revision</div>
                        <div style={{ fontWeight:650, color:'var(--text)', marginTop:2 }}>
                          {result.correct ? `Advance to deeper ${conceptEvaluated} problems` : `Review core rules & examples of ${conceptEvaluated}`}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {hintShown && (
              <div style={{ background:'var(--info-tint)', border:'1px solid var(--border)', borderRadius:12, padding:'10px 14px', marginBottom:'0.9rem', fontSize:'0.82rem', color:'var(--info-deep, #2E6FA8)' }}>
                <Lightbulb size={14} style={{ display:'inline', verticalAlign:'-2px', marginRight:5 }}/>
                <strong>Hint:</strong> This {q.difficulty} {q.topic} question focuses on {conceptEvaluated}. Focus on the core definition and eliminate extreme options.
              </div>
            )}

            <div style={{ display:'flex', gap:10 }}>
              {!answered ? (
                <>
                  <Button onClick={submitAnswer} disabled={selected===null || submitting} style={{ flex:1 }}>
                    {submitting ? 'Checking…' : 'Submit Answer'}
                  </Button>
                  <Button variant="secondary" onClick={()=>setHintShown(h=>!h)}>
                    <Lightbulb size={14}/> Hint
                  </Button>
                </>
              ) : (
                <Button onClick={nextQuestion} style={{ flex:1 }}>
                  {qIndex+1 < session.questions.length ? <>Next Question <ChevronRight size={15}/></> : 'See Results'}
                </Button>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Right Panel */}
      <aside className="soft-card" style={{ padding:'1.2rem', position:'sticky', top:16 }}>
        <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-faint)', letterSpacing:'0.05em', textTransform:'uppercase' }}>Current Level</div>
        <div style={{ fontSize:'1.4rem', fontWeight:800, margin:'4px 0 6px' }}>Level {user?.level || 1}</div>
        <Badge tone="info" style={{ marginBottom:14 }}>Adaptive difficulty: {q.difficulty}</Badge>

        <div style={{ fontSize:'0.76rem', color:'var(--text-muted)', marginBottom:6, display:'flex', justifyContent:'space-between' }}>
          <span>Question progress</span>
          <b>{qIndex + 1}/{session.questions.length}</b>
        </div>
        <div style={{ height:8, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden', marginBottom:16 }}>
          <div style={{ width:`${progress}%`, height:'100%', background:'var(--primary)', borderRadius:99, transition:'width 300ms ease' }}/>
        </div>

        <div style={{ display:'flex', justifyContent:'center', margin:'6px 0' }}>
          <QuizAssistant width={142} height={116}/>
        </div>
        <p style={{ fontSize:'0.78rem', color:'var(--text-muted)', margin:'6px 0 0', textAlign:'center' }}>
          {user?.xp || 0} XP earned · stay focused!
        </p>
      </aside>
    </div>
  )
}
