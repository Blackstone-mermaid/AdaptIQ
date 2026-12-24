import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { authAPI, phi3API } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { Brain, Plus, X, CheckCircle, Sparkles, ArrowLeft, ArrowRight } from 'lucide-react'
import Mascot from '../components/Mascot'

const SUGGESTED = [
  'Mathematics','Physics','Chemistry','Biology','Computer Science',
  'History','Economics','Psychology','Philosophy','Literature',
  'Data Science','Machine Learning','Programming','Statistics','Geography',
]

const GOALS = [
  { v:'exam_prep',    label:'Exam prep',    desc:'Boards, GATE, JEE, certifications' },
  { v:'career',       label:'Career skills',desc:'Job-ready skills & interviews' },
  { v:'academic',     label:'School / college', desc:'Keep up with coursework' },
  { v:'hobby',        label:'Curiosity',    desc:'Learn for fun & growth' },
]
const LEVELS = [
  { v:'beginner',     label:'Beginner',     desc:'Just starting out' },
  { v:'intermediate', label:'Intermediate', desc:'Know the basics' },
  { v:'advanced',     label:'Advanced',     desc:'Comfortable with the topic' },
]
const STYLES = [
  { v:'visual',   label:'Visual',   desc:'Diagrams & examples' },
  { v:'reading',  label:'Reading',  desc:'Notes & explanations' },
  { v:'practice', label:'Practice', desc:'Quizzes & problems' },
]
const TIMES = [15, 30, 45, 60, 90]

const STEP_TITLES = [
  { title:'What do you want to learn?', sub:'Pick your subjects — I\'ll build a path that adapts to you.' },
  { title:'What\'s your goal?',        sub:'This helps me tune difficulty and pacing.' },
  { title:'How much time daily?',      sub:'Small daily sessions beat weekend cramming.' },
]

const chip = (active) => ({
  padding:'8px 16px',borderRadius:12,cursor:'pointer',fontFamily:'Source Sans 3,sans-serif',
  fontSize:'0.85rem',fontWeight:active?600:500,transition:'all 0.15s',textAlign:'left',
  border:`1.5px solid ${active?'var(--primary)':'var(--border)'}`,
  background:active?'color-mix(in srgb, var(--primary) 10%, transparent)':'var(--surface)',
  color:active?'var(--primary)':'var(--text)',
})

export default function OnboardingPage() {
  const { updateUser } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState([])
  const [custom, setCustom] = useState('')
  const [validating, setValidating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [validationStates, setValidationStates] = useState({})
  const [goal, setGoal] = useState(null)
  const [level, setLevel] = useState(null)
  const [style, setStyle] = useState(null)
  const [minutes, setMinutes] = useState(30)

  const toggle = (s) => {
    setSelected(prev => prev.includes(s) ? prev.filter(x => x !== s) : prev.length < 8 ? [...prev, s] : prev)
  }

  const addCustom = async () => {
    const s = custom.trim()
    if (!s || selected.includes(s)) { setCustom(''); return }
    if (selected.length >= 8) { toast.error('Max 8 subjects'); return }

    setValidating(true)
    setValidationStates(v => ({...v, [s]: 'checking'}))
    try {
      const res = await phi3API.validateSubject({ subject: s })
      if (res.data.valid) {
        const normalized = res.data.normalized || s
        setSelected(prev => [...prev, normalized])
        setValidationStates(v => ({...v, [normalized]: 'valid'}))
        toast.success(`"${normalized}" added!`)
      } else {
        setValidationStates(v => ({...v, [s]: 'invalid'}))
        toast.error(res.data.message || `"${s}" is not a valid subject`)
        setTimeout(() => setValidationStates(v => { const n={...v}; delete n[s]; return n }), 3000)
      }
    } catch {
      if (/^[A-Za-z][A-Za-z\s\-]{1,50}$/.test(s)) {
        setSelected(prev => [...prev, s])
        setValidationStates(v => ({...v, [s]: 'valid'}))
      } else {
        toast.error('Please enter a valid subject name')
      }
    } finally {
      setCustom(''); setValidating(false)
    }
  }

  const canNext = step === 0 ? selected.length >= 1 : true

  const save = async (skipRest = false) => {
    if (selected.length < 1) { toast.error('Please select at least 1 subject'); return }
    setSaving(true)
    try {
      const res = await authAPI.completeOnboarding({
        subjects: selected,
        learning_goal: skipRest ? null : goal,
        experience_level: skipRest ? null : level,
        preferred_style: skipRest ? null : style,
        daily_minutes: skipRest ? null : minutes,
      })
      updateUser(res.data)
      toast.success("You're all set — let's learn!")
      navigate('/dashboard')
    } catch { toast.error('Failed to save — please try again') }
    finally { setSaving(false) }
  }

  const mascotState = ['waving','thinking','celebrating'][step]
  const meta = STEP_TITLES[step]

  return (
    <div style={{minHeight:'100vh',background:'linear-gradient(160deg,var(--surface-alt),var(--bg) 55%,var(--surface-alt))',display:'flex',alignItems:'center',justifyContent:'center',padding:'1.5rem'}}>
      <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} style={{width:'100%',maxWidth:620}}>
        {/* Progress */}
        <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:'1.4rem'}}>
          <div style={{flex:1,height:6,background:'var(--surface-alt)',borderRadius:4,overflow:'hidden'}}>
            <motion.div animate={{width:`${((step+1)/3)*100}%`}} transition={{duration:0.3}} style={{height:'100%',background:'linear-gradient(90deg,var(--primary),var(--secondary))',borderRadius:4}}/>
          </div>
          <span style={{fontSize:'0.78rem',fontWeight:600,color:'var(--text-faint)'}}>Step {step+1} of 3</span>
          {step>0 && <button onClick={()=>setStep(s=>s-1)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-muted)',display:'flex',alignItems:'center',gap:4,fontSize:'0.82rem',fontWeight:600,padding:'4px 8px'}}><ArrowLeft size={14}/>Back</button>}
        </div>

        {/* Header */}
        <div style={{textAlign:'center',marginBottom:'1.4rem'}}>
          <Mascot state={mascotState} size={80} style={{margin:'0 auto 6px'}}/>
          <h1 style={{fontSize:'1.8rem',fontWeight:700,color:'var(--text)',fontFamily:"'Sora',sans-serif"}}>{meta.title}</h1>
          <p style={{color:'var(--text-muted)',fontSize:'0.9rem',marginTop:6}}>{meta.sub}</p>
        </div>

        <div style={{background:'var(--surface)',borderRadius:20,padding:'1.8rem',boxShadow:'var(--shadow-card)',border:'1px solid var(--border)'}}>
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{opacity:0,x:24}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-24}} transition={{duration:0.22}}>
              {step === 0 && (
                <>
                  {/* Suggested subjects */}
                  <div style={{fontSize:'0.78rem',fontWeight:600,color:'var(--text-faint)',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:10}}>Suggested</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:'1.4rem'}}>
                    {SUGGESTED.map(s => (
                      <button key={s} onClick={()=>toggle(s)} style={{
                        padding:'6px 14px',borderRadius:999,cursor:'pointer',fontFamily:'Source Sans 3,sans-serif',
                        border:`1.5px solid ${selected.includes(s)?'var(--primary)':'var(--border)'}`,
                        background:selected.includes(s)?'color-mix(in srgb, var(--primary) 10%, transparent)':'none',
                        color:selected.includes(s)?'var(--primary)':'var(--text-muted)',
                        fontSize:'0.82rem',fontWeight:selected.includes(s)?600:400,transition:'all 0.15s',
                        display:'flex',alignItems:'center',gap:5}}>
                        {selected.includes(s) && <CheckCircle size={12}/>}{s}
                      </button>
                    ))}
                  </div>

                  {/* Custom subject input */}
                  <div style={{fontSize:'0.78rem',fontWeight:600,color:'var(--text-faint)',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}}>Add any subject</div>
                  <div style={{display:'flex',gap:8,marginBottom:'1.4rem'}}>
                    <input value={custom} onChange={e=>setCustom(e.target.value)}
                      onKeyDown={e=>e.key==='Enter'&&addCustom()}
                      placeholder="e.g. Quantum Physics, Jazz Theory, Legal Studies..."
                      style={{flex:1,padding:'10px 14px',borderRadius:10,border:'1.5px solid var(--border)',fontSize:'0.85rem',fontFamily:'Source Sans 3,sans-serif',color:'var(--text)',outline:'none',background:'var(--bg)'}}/>
                    <button onClick={addCustom} disabled={validating||!custom.trim()} style={{padding:'10px 16px',background:validating||!custom.trim()?'var(--surface-alt)':'linear-gradient(135deg,var(--primary),var(--primary-deep))',color:validating||!custom.trim()?'var(--text-faint)':'var(--on-primary)',border:'none',borderRadius:10,cursor:validating||!custom.trim()?'not-allowed':'pointer',fontFamily:'Source Sans 3,sans-serif',display:'flex',alignItems:'center',gap:6,fontSize:'0.85rem',fontWeight:600}}>
                      {validating?<div style={{width:14,height:14,border:'2px solid var(--border-strong)',borderTopColor:'var(--primary)',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>:<><Sparkles size={14}/> Add</>}
                    </button>
                  </div>

                  {/* Selected subjects */}
                  {selected.length > 0 && (
                    <div style={{marginBottom:'1.4rem'}}>
                      <div style={{fontSize:'0.78rem',fontWeight:600,color:'var(--text-faint)',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}}>Selected ({selected.length}/8)</div>
                      <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                        <AnimatePresence>
                          {selected.map(s => (
                            <motion.div key={s} initial={{scale:0.8,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.8,opacity:0}}
                              style={{display:'flex',alignItems:'center',gap:6,padding:'5px 12px',background:'var(--surface-alt)',border:'1px solid var(--border)',borderRadius:999,fontSize:'0.8rem',fontWeight:600,color:'var(--primary)'}}>
                              {s}
                              <button onClick={()=>setSelected(p=>p.filter(x=>x!==s))} aria-label={`Remove ${s}`} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-faint)',padding:0,display:'flex'}}>
                                <X size={12}/>
                              </button>
                            </motion.div>
                          ))}
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </>
              )}

              {step === 1 && (
                <div style={{display:'flex',flexDirection:'column',gap:'1.3rem'}}>
                  <div>
                    <div style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text)',marginBottom:8}}>Learning goal</div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}>
                      {GOALS.map(g=>(
                        <button key={g.v} onClick={()=>setGoal(g.v)} style={chip(goal===g.v)}>
                          <div style={{fontWeight:600,fontSize:'0.85rem'}}>{g.label}</div>
                          <div style={{fontSize:'0.72rem',opacity:0.7,marginTop:2}}>{g.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text)',marginBottom:8}}>Experience level</div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8}}>
                      {LEVELS.map(l=>(
                        <button key={l.v} onClick={()=>setLevel(l.v)} style={chip(level===l.v)}>
                          <div style={{fontWeight:600,fontSize:'0.85rem'}}>{l.label}</div>
                          <div style={{fontSize:'0.72rem',opacity:0.7,marginTop:2}}>{l.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text)',marginBottom:8}}>Preferred style</div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8}}>
                      {STYLES.map(s=>(
                        <button key={s.v} onClick={()=>setStyle(s.v)} style={chip(style===s.v)}>
                          <div style={{fontWeight:600,fontSize:'0.85rem'}}>{s.label}</div>
                          <div style={{fontSize:'0.72rem',opacity:0.7,marginTop:2}}>{s.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div>
                  <div style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text)',marginBottom:12}}>Minutes per day</div>
                  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:'1.4rem'}}>
                    {TIMES.map(m=>(
                      <button key={m} onClick={()=>setMinutes(m)} style={{...chip(minutes===m),flex:1,minWidth:70,textAlign:'center'}}>
                        <div style={{fontWeight:700,fontSize:'1rem'}}>{m}</div>
                        <div style={{fontSize:'0.7rem',opacity:0.7}}>min</div>
                      </button>
                    ))}
                  </div>
                  <div style={{background:'var(--surface-alt)',borderRadius:12,padding:'0.9rem 1.1rem',fontSize:'0.84rem',color:'var(--text-muted)',lineHeight:1.6}}>
                    <strong style={{color:'var(--text)'}}>Tip:</strong> {minutes} focused minutes daily compounds faster than long weekend sessions. AdaptIQ spaces your revision around this goal.
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Nav buttons */}
          <div style={{display:'flex',gap:10,marginTop:'1.6rem'}}>
            {step < 2 ? (
              <button onClick={()=>setStep(s=>s+1)} disabled={!canNext}
                style={{flex:1,padding:'12px',background:!canNext?'var(--surface-alt)':'linear-gradient(135deg,var(--primary),var(--primary-deep))',color:!canNext?'var(--text-faint)':'var(--on-primary)',border:'none',borderRadius:12,fontSize:'0.95rem',fontWeight:600,cursor:!canNext?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',justifyContent:'center',gap:8}}>
                Continue <ArrowRight size={16}/>
              </button>
            ) : (
              <button onClick={()=>save(false)} disabled={saving}
                style={{flex:1,padding:'12px',background:'linear-gradient(135deg,var(--primary),var(--primary-deep))',color:'var(--on-primary)',border:'none',borderRadius:12,fontSize:'0.95rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                {saving?'Setting things up...':'Start learning →'}
              </button>
            )}
            {step === 0 && (
              <button onClick={()=>save(true)} disabled={saving||selected.length<1}
                style={{padding:'12px 18px',background:'none',border:'1px solid var(--border)',color:'var(--text-muted)',borderRadius:12,fontSize:'0.85rem',fontWeight:600,cursor:'pointer',fontFamily:'Source Sans 3,sans-serif'}}>
                Skip details
              </button>
            )}
          </div>
        </div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </motion.div>
    </div>
  )
}
