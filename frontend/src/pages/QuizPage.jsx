import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import { quizAPI, phi3API } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { Clock, Lightbulb, ChevronRight, Brain, Zap, RotateCcw, Sparkles, CheckCircle, XCircle, Play, Settings } from 'lucide-react'

const DIFF_STYLE = { easy:{bg:'#E1F5EE',color:'#0F6E56'}, medium:{bg:'#FEF3E0',color:'#854F0B'}, hard:{bg:'#FBEAF0',color:'#993556'}, auto:{bg:'#EEEDFE',color:'#534AB7'} }
const LETTERS = ['A','B','C','D']

const SETUP_INITIAL = { topic:'', subtopic:'', difficulty:'auto', count:5 }

export default function QuizPage() {
  const { user, updateUser } = useAuth()
  // ── States ──────────────────────────────────────
  const [phase, setPhase] = useState('setup')   // setup | generating | quiz | results
  const [setup, setSetup] = useState(SETUP_INITIAL)
  const [session, setSession] = useState(null)   // { session_id, questions, total, topic }
  const [qIndex, setQIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [answered, setAnswered] = useState(false)
  const [result, setResult] = useState(null)
  const [confidence, setConfidence] = useState('fairly_sure')
  const [hintShown, setHintShown] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [timer, setTimer] = useState(0)
  const [sessionResults, setSessionResults] = useState([])  // [{correct, question, selected}]
  const [aiStatus, setAiStatus] = useState(null)
  const timerRef = useRef(null)
  const startRef = useRef(Date.now())

  useEffect(() => {
    phi3API.getStatus().then(r => setAiStatus(r.data)).catch(() => {})
    // Pre-fill from user focus subjects
    if (user?.focus_subjects?.length > 0) {
      setSetup(s => ({...s, topic: s.topic || user.focus_subjects[0]}))
    }
  }, [])

  // Timer
  useEffect(() => {
    if (phase === 'quiz' && !answered) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [phase, answered, qIndex])

  const startQuiz = async () => {
    if (!setup.topic.trim()) { toast.error('Please enter a subject'); return }
    setGenerating(true)
    try {
      const res = await phi3API.generate({
        topic: setup.topic.trim(),
        subtopic: setup.subtopic.trim(),
        difficulty: setup.difficulty,
        count: Number(setup.count)
      })
      if (!res.data.questions?.length) throw new Error('No questions returned')
      setSession(res.data)
      setQIndex(0)
      setSessionResults([])
      setSelected(null); setAnswered(false); setResult(null)
      setHintShown(false); setTimer(0)
      startRef.current = Date.now()
      setPhase('quiz')
      toast.success(`✅ ${res.data.questions.length} questions loaded!`)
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
        hint_used: hintShown
      })
      setResult(res.data)
      setAnswered(true)
      setSessionResults(prev => [...prev, { correct: res.data.correct, q, selected, result: res.data }])
      // Prefer authoritative user values from the server when available
      if (res.data.user) {
        try { updateUser(res.data.user) } catch (e) {}
        if (res.data.correct) toast.success(`+${res.data.xp_earned || 0} XP`, { duration: 1200 })
      } else {
        const earned = res.data.xp_earned || 0
        if (earned) {
          try {
            const newXp = (user?.xp || 0) + earned
            const newLevel = Math.floor(newXp / 100) + 1
            updateUser({ xp: newXp, level: newLevel })
          } catch (e) {}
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
    setSetup(s => ({...s, topic: user?.focus_subjects?.[0] || '', subtopic:''}))
  }

  const formatTime = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

  // ── SETUP PHASE ──────────────────────────────────
  if (phase === 'setup') {
    return (
      <div style={{maxWidth:560,margin:'0 auto'}}>
        <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
          <div style={{marginBottom:'1.5rem'}}>
            <h1 style={{fontSize:'1.55rem',fontWeight:700,color:'#1a1440',display:'flex',alignItems:'center',gap:10}}>
              <Brain size={22} color="#534AB7"/> Generate Your Quiz
            </h1>
            <p style={{color:'#6B63A3',fontSize:'0.88rem',marginTop:4}}>Enter any subject — AI will create personalised questions just for you</p>
          </div>

          {/* AI Status Banner */}
          {aiStatus && (
            <div style={{
              padding:'10px 14px', borderRadius:10, marginBottom:'1.5rem',
              fontSize:'0.78rem', display:'flex', gap:8, alignItems:'flex-start',
              background: aiStatus.available ? 'linear-gradient(90deg,#E1F5EE,#F0EFFE)' : '#FEF3E0',
              border: `1px solid ${aiStatus.available ? '#9FE1CB' : '#FFCC80'}`,
              color: aiStatus.available ? '#0F6E56' : '#854F0B'
            }}>
              <Sparkles size={14} style={{flexShrink:0,marginTop:1}}/>
              <div>
                {aiStatus.available ? (
                  <strong>✅ AI Ready — Question generator available</strong>
                ) : (
                  <>
                    <strong>⚠️ AI Token Not Configured — Template questions in use</strong>
                    <div style={{marginTop:5,fontSize:'0.72rem',lineHeight:1.6}}>
                      To enable real AI questions: add <code style={{background:'#FAEEDA',padding:'1px 5px',borderRadius:3}}>HF_API_TOKEN=hf_...</code> to <code style={{background:'#FAEEDA',padding:'1px 5px',borderRadius:3}}>backend/.env</code>
                      <br/>Get a free token at <strong>huggingface.co/settings/tokens</strong>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div style={{background:'#fff',borderRadius:16,padding:'1.8rem',boxShadow:'0 4px 24px rgba(83,74,183,0.10)',border:'1px solid rgba(127,119,221,0.09)'}}>
            {/* Subject */}
            <div style={{marginBottom:'1rem'}}>
              <label style={{display:'block',fontSize:'0.8rem',fontWeight:600,color:'#6B63A3',marginBottom:6}}>Subject *</label>
              <input value={setup.topic} onChange={e=>setSetup(s=>({...s,topic:e.target.value}))}
                placeholder="e.g. Mathematics, Organic Chemistry, World History..."
                style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1.5px solid rgba(127,119,221,0.2)',fontSize:'0.88rem',fontFamily:'Sora,sans-serif',color:'#1a1440',outline:'none'}}/>
              {/* Quick-pick from focus subjects */}
              {user?.focus_subjects?.length > 0 && (
                <div style={{display:'flex',flexWrap:'wrap',gap:5,marginTop:7}}>
                  {user.focus_subjects.map(s => (
                    <button key={s} onClick={()=>setSetup(p=>({...p,topic:s}))}
                      style={{padding:'3px 10px',borderRadius:14,border:`1px solid ${setup.topic===s?'#534AB7':'rgba(127,119,221,0.2)'}`,background:setup.topic===s?'#EEEDFE':'none',color:setup.topic===s?'#534AB7':'#9D97C8',fontSize:'0.72rem',cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Subtopic */}
            <div style={{marginBottom:'1rem'}}>
              <label style={{display:'block',fontSize:'0.8rem',fontWeight:600,color:'#6B63A3',marginBottom:6}}>Subtopic <span style={{fontWeight:400,opacity:0.7}}>(optional)</span></label>
              <input value={setup.subtopic} onChange={e=>setSetup(s=>({...s,subtopic:e.target.value}))}
                placeholder="e.g. Quadratic Equations, French Revolution, Photosynthesis..."
                style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1.5px solid rgba(127,119,221,0.2)',fontSize:'0.88rem',fontFamily:'Sora,sans-serif',color:'#1a1440',outline:'none'}}/>
            </div>

            {/* Difficulty + Count row */}
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:'1.5rem'}}>
              <div>
                <label style={{display:'block',fontSize:'0.8rem',fontWeight:600,color:'#6B63A3',marginBottom:6}}>Difficulty</label>
                <div style={{display:'flex',gap:6}}>
                  {['auto','easy','medium','hard'].map(d => (
                    <button key={d} onClick={()=>setSetup(s=>({...s,difficulty:d}))}
                      style={{flex:1,padding:'8px 4px',borderRadius:8,border:`1.5px solid ${setup.difficulty===d?DIFF_STYLE[d].color:'rgba(127,119,221,0.2)'}`,background:setup.difficulty===d?DIFF_STYLE[d].bg:'none',color:setup.difficulty===d?DIFF_STYLE[d].color:'#6B63A3',fontSize:'0.72rem',fontWeight:setup.difficulty===d?600:400,cursor:'pointer',fontFamily:'Sora,sans-serif',textTransform:'capitalize',whiteSpace:'nowrap'}}>
                      {d==='auto'?'Auto':d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{display:'block',fontSize:'0.8rem',fontWeight:600,color:'#6B63A3',marginBottom:6}}>Questions</label>
                <div style={{display:'flex',gap:6}}>
                  {[5,10,20].map(n => (
                    <button key={n} onClick={()=>setSetup(s=>({...s,count:n}))}
                      style={{flex:1,padding:'8px 4px',borderRadius:8,border:`1.5px solid ${setup.count===n?'#534AB7':'rgba(127,119,221,0.2)'}`,background:setup.count===n?'#EEEDFE':'none',color:setup.count===n?'#534AB7':'#6B63A3',fontSize:'0.82rem',fontWeight:setup.count===n?600:400,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button onClick={startQuiz} disabled={generating||!setup.topic.trim()} style={{width:'100%',padding:'12px',background:!setup.topic.trim()?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:!setup.topic.trim()?'#9D97C8':'#fff',border:'none',borderRadius:10,fontSize:'0.92rem',fontWeight:600,cursor:!setup.topic.trim()?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',justifyContent:'center',gap:8,transition:'all 0.2s'}}>
              {generating ? (
                <><div style={{width:16,height:16,border:'2px solid rgba(255,255,255,0.3)',borderTopColor:'#fff',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/> Generating {setup.count} questions…</>
              ) : (
                <><Sparkles size={16}/> Generate & Start Quiz</>
              )}
            </button>

            {generating && (
              <div style={{marginTop:10,background:'#EEEDFE',borderRadius:8,padding:'8px 14px',fontSize:'0.75rem',color:'#534AB7',textAlign:'center'}}>
                ⏳ AI is generating {setup.count} unique {setup.difficulty==='auto'?'adaptive':setup.difficulty} {setup.topic} questions… (10–60 seconds)
              </div>
            )}
          </div>
        </motion.div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    )
  }

  // ── RESULTS PHASE ──────────────────────────────────
  if (phase === 'results') {
    const score = sessionResults.filter(r=>r.correct).length
    const pct = Math.round(score / sessionResults.length * 100)
    return (
      <div style={{maxWidth:560,margin:'0 auto'}}>
        <motion.div initial={{opacity:0,scale:0.95}} animate={{opacity:1,scale:1}}>
          <div style={{background:'linear-gradient(135deg,#3C3489,#534AB7,#7F77DD)',borderRadius:20,padding:'2rem',color:'#fff',textAlign:'center',marginBottom:'1.5rem'}}>
            <div style={{fontSize:'3rem',marginBottom:'0.5rem'}}>{pct>=80?'🏆':pct>=60?'⭐':'📚'}</div>
            <div style={{fontSize:'1.6rem',fontWeight:700}}>Quiz Complete!</div>
            <div style={{fontSize:'1rem',opacity:0.85,marginTop:4}}>{session?.topic}{session?.subtopic?` — ${session.subtopic}`:''} · {session?.difficulty}</div>
            <div style={{fontSize:'2.8rem',fontWeight:700,margin:'1rem 0'}}>{score}/{sessionResults.length}</div>
            <div style={{fontSize:'1rem',opacity:0.75}}>{pct}% accuracy · {sessionResults.reduce((a,r)=>a+(r.result?.xp_earned||0),0)} XP earned</div>
          </div>
          {/* Per-question breakdown */}
          <div style={{background:'#fff',borderRadius:16,padding:'1.3rem',boxShadow:'0 2px 16px rgba(83,74,183,0.1)',border:'1px solid rgba(127,119,221,0.09)',marginBottom:'1rem'}}>
            <div style={{fontSize:'0.85rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>Question Breakdown</div>
            {sessionResults.map((r,i)=>(
              <div key={i} style={{display:'flex',gap:10,padding:'8px 0',borderBottom:'1px solid #F0EFFE'}}>
                <div style={{width:22,height:22,borderRadius:'50%',background:r.correct?'#1D9E75':'#D4537E',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  {r.correct?<CheckCircle size={13} color="#fff"/>:<XCircle size={13} color="#fff"/>}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:'0.78rem',color:'#1a1440',lineHeight:1.4}}>{r.q.question_text.slice(0,80)}…</div>
                  {!r.correct && <div style={{fontSize:'0.7rem',color:'#9D97C8',marginTop:2}}>Correct: {r.q.options[r.q.correct_answer]}</div>}
                </div>
              </div>
            ))}
          </div>
          <div style={{display:'flex',gap:10}}>
            <button onClick={resetSetup} style={{flex:1,padding:'11px',background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,fontSize:'0.88rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
              New Quiz
            </button>
            <button onClick={()=>{setPhase('setup');setSetup(s=>({...s,topic:session?.topic||s.topic}))}} style={{flex:1,padding:'11px',background:'none',border:'1.5px solid rgba(127,119,221,0.3)',color:'#534AB7',borderRadius:10,fontSize:'0.88rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
              Retry Same Topic
            </button>
          </div>
        </motion.div>
      </div>
    )
  }

  // ── QUIZ PHASE ──────────────────────────────────
  const q = session.questions[qIndex]
  const ds = DIFF_STYLE[q.difficulty] || DIFF_STYLE.medium
  const progress = ((qIndex + (answered ? 1 : 0)) / session.questions.length) * 100

  return (
    <div style={{maxWidth:620,margin:'0 auto'}}>
      {/* Quiz header */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'0.8rem'}}>
        <div>
          <h2 style={{fontWeight:700,fontSize:'1rem',color:'#1a1440'}}>{session.topic}{session.subtopic?` — ${session.subtopic}`:''}</h2>
          <p style={{fontSize:'0.75rem',color:'#6B63A3',marginTop:2}}>Question {qIndex+1} of {session.questions.length}</p>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <span style={{padding:'3px 12px',borderRadius:16,fontSize:'0.72rem',fontWeight:600,background:ds.bg,color:ds.color}}>{q.difficulty}</span>
          <button onClick={resetSetup} style={{background:'none',border:'1.5px solid rgba(127,119,221,0.2)',borderRadius:8,padding:'5px 10px',cursor:'pointer',color:'#9D97C8',display:'flex',alignItems:'center',gap:4,fontSize:'0.72rem',fontFamily:'Sora,sans-serif'}}>
            <Settings size={12}/> Setup
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{height:5,background:'#EEEDFE',borderRadius:3,marginBottom:'1rem',overflow:'hidden'}}>
        <div style={{width:`${progress}%`,height:'100%',background:'linear-gradient(90deg,#7F77DD,#534AB7)',borderRadius:3,transition:'width 0.4s ease'}}/>
      </div>

      {/* Timer row */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'0.8rem'}}>
        <div style={{display:'flex',alignItems:'center',gap:5,fontSize:'0.82rem',fontWeight:600,color:timer>(q.estimated_time||30)?'#D4537E':'#6B63A3'}}>
          <Clock size={14}/> {formatTime(timer)}
        </div>
        <div style={{display:'flex',gap:6}}>
          {session.questions.map((_,i)=>(
            <div key={i} style={{width:8,height:8,borderRadius:'50%',background:
              i<qIndex?(sessionResults[i]?.correct?'#1D9E75':'#D4537E'):
              i===qIndex?'#7F77DD':'#EEEDFE'}}/>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={qIndex} initial={{opacity:0,x:20}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-20}} transition={{duration:0.2}}>
          {/* Question card */}
          <div style={{background:'#fff',borderRadius:16,padding:'1.6rem',boxShadow:'0 4px 24px rgba(83,74,183,0.10)',border:'1px solid rgba(127,119,221,0.09)',marginBottom:'1rem'}}>
            <div style={{fontSize:'0.7rem',fontWeight:600,color:'#9D97C8',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.05em'}}>Question {qIndex+1}</div>
            <div style={{fontSize:'1rem',fontWeight:500,color:'#1a1440',lineHeight:1.65}}>{q.question_text}</div>
            {q.ai_generated && (
              <div style={{display:'inline-flex',alignItems:'center',gap:4,background:'#EEEDFE',borderRadius:6,padding:'2px 8px',fontSize:'0.65rem',fontWeight:600,color:'#534AB7',marginTop:10}}>
                <Zap size={9}/> AI Generated
              </div>
            )}
          </div>

          {/* Options */}
          <div style={{display:'flex',flexDirection:'column',gap:8,marginBottom:'1rem'}}>
            {q.options?.map((opt,i)=>{
              let bg='#fff', border='rgba(127,119,221,0.18)', color='#1a1440'
              if(answered) {
                if(i===q.correct_answer){bg='#E1F5EE';border='#1D9E75';color='#0F6E56'}
                else if(i===selected&&!result?.correct){bg='#FBEAF0';border='#D4537E';color='#993556'}
              } else if(i===selected){bg='#EEEDFE';border='#534AB7';color='#534AB7'}
              return (
                <motion.div key={i} whileHover={!answered?{scale:1.005}:{}} onClick={()=>!answered&&setSelected(i)}
                  style={{display:'flex',alignItems:'center',gap:11,padding:'11px 14px',borderRadius:10,border:`1.5px solid ${border}`,background:bg,color,cursor:answered?'default':'pointer',transition:'all 0.15s'}}>
                  <div style={{width:25,height:25,borderRadius:7,background:answered&&i===q.correct_answer?'#9FE1CB':answered&&i===selected?'#F4C0D1':'#EEEDFE',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'0.72rem',fontWeight:700,color:answered&&i===q.correct_answer?'#0F6E56':answered&&i===selected?'#993556':'#534AB7',flexShrink:0}}>
                    {LETTERS[i]}
                  </div>
                  <span style={{fontSize:'0.88rem',lineHeight:1.45,flex:1}}>{opt}</span>
                  {answered&&i===q.correct_answer&&<CheckCircle size={15} color="#1D9E75"/>}
                  {answered&&i===selected&&!result?.correct&&<XCircle size={15} color="#D4537E"/>}
                </motion.div>
              )
            })}
          </div>

          {/* Confidence selector */}
          {!answered && (
            <div style={{display:'flex',alignItems:'center',gap:7,marginBottom:'1rem',flexWrap:'wrap'}}>
              <span style={{fontSize:'0.75rem',color:'#6B63A3',fontWeight:500}}>Confidence:</span>
              {['not_sure','fairly_sure','very_sure'].map(c=>(
                <button key={c} onClick={()=>setConfidence(c)} style={{padding:'3px 12px',borderRadius:16,border:`1px solid ${confidence===c?'#534AB7':'rgba(127,119,221,0.2)'}`,background:confidence===c?'#EEEDFE':'none',color:confidence===c?'#534AB7':'#6B63A3',fontSize:'0.72rem',fontWeight:500,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                  {c.replace('_',' ')}
                </button>
              ))}
            </div>
          )}

          {/* Feedback */}
          {answered && result && (
            <motion.div initial={{opacity:0,y:5}} animate={{opacity:1,y:0}}
              style={{background:result.correct?'linear-gradient(135deg,#E1F5EE,#EAF3DE)':'linear-gradient(135deg,#FBEAF0,#FAEEDA)',border:`1px solid ${result.correct?'#9FE1CB':'#F4C0D1'}`,borderRadius:10,padding:'12px 14px',marginBottom:'1rem'}}>
              <div style={{display:'flex',gap:8}}>
                <span style={{fontSize:'1.1rem'}}>{result.correct?'✅':'❌'}</span>
                <div>
                  <div style={{fontSize:'0.82rem',fontWeight:600,color:'#1a1440',marginBottom:3}}>
                    {result.correct?`Correct! +${result.xp_earned} XP`:'Incorrect'}
                    {result.streak>1&&<span style={{marginLeft:8,fontSize:'0.7rem',background:'#EEEDFE',color:'#534AB7',padding:'1px 7px',borderRadius:10}}>🔥 {result.streak} streak</span>}
                  </div>
                  <div style={{fontSize:'0.8rem',color:'#1a1440',lineHeight:1.6}}>{result.explanation}</div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Hint */}
          {hintShown && (
            <div style={{background:'#EEEDFE',borderRadius:10,padding:'8px 14px',marginBottom:'0.8rem',fontSize:'0.78rem',color:'#534AB7'}}>
              💡 <strong>Hint:</strong> This {q.difficulty} {q.topic} question focuses on {q.tags?.[0]||q.subtopic||'core concepts'}. Think carefully about the key principles.
            </div>
          )}

          {/* Action buttons */}
          <div style={{display:'flex',gap:8}}>
            {!answered ? (
              <>
                <button onClick={submitAnswer} disabled={selected===null||submitting}
                  style={{flex:1,padding:'11px',background:selected===null?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:selected===null?'#9D97C8':'#fff',border:'none',borderRadius:10,fontSize:'0.88rem',fontWeight:600,cursor:selected===null?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',transition:'all 0.2s'}}>
                  {submitting?'Checking…':'Submit Answer'}
                </button>
                <button onClick={()=>setHintShown(h=>!h)} style={{padding:'11px 14px',background:'none',border:'1.5px solid rgba(127,119,221,0.2)',borderRadius:10,color:'#6B63A3',cursor:'pointer',display:'flex',alignItems:'center',gap:5,fontSize:'0.82rem',fontFamily:'Sora,sans-serif'}}>
                  <Lightbulb size={14}/> Hint
                </button>
              </>
            ) : (
              <button onClick={nextQuestion} style={{flex:1,padding:'11px',background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,fontSize:'0.88rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',justifyContent:'center',gap:7}}>
                {qIndex+1<session.questions.length?<>Next Question <ChevronRight size={15}/></>:'See Results 🏆'}
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
