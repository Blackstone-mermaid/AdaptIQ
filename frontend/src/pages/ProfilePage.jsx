import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { authAPI, phi3API, analyticsAPI, quizAPI, masteryAPI, recommendationsAPI } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import {
  User, X, Sparkles, Save, Brain, SlidersHorizontal,
  Trophy, Flame, Target, BookOpen, Award, Bell, Calendar, Lock,
  TrendingUp, AlertCircle, CheckCircle,
} from 'lucide-react'
import { PageHeader, Card, Button, StatCard, Badge, ThemeToggle } from '../components/ui'
import { ProfileJourneyArt, FlameMark, TrophyMark, BadgeMark, TargetMark } from '../components/illustrations'

const SUGGESTED = [
  'Mathematics','Physics','Chemistry','Biology','Computer Science',
  'History','Economics','Psychology','Philosophy','Literature',
  'Data Science','Machine Learning','Programming','Statistics',
  'Geography','Political Science','Sociology','Accounting','Finance',
]

const LEVEL_TITLES = ['','Beginner','Explorer','Apprentice','Practitioner','Intermediate','Advanced','Expert','Master','Grandmaster','Legend']
const GOALS = [
  { v:'exam_prep', label:'Exam prep' },
  { v:'career', label:'Career skills' },
  { v:'academic', label:'School / college' },
  { v:'hobby', label:'Curiosity' },
]

const ACHIEVEMENTS = [
  { id:'first_quiz', name:'First Quiz Completed', desc:'Answered your first quiz question', icon:Target, bg:'var(--lavender)', fg:'var(--primary)', check: s => (s?.total_questions || 0) >= 1 },
  { id:'streak7',    name:'Seven-Day Streak',     desc:'Maintained a 7-day learning streak', icon:Flame, bg:'var(--sun-tint)', fg:'#A86A00', check: (s, u) => (u?.streak || 0) >= 7 },
  { id:'explorer',   name:'Subject Explorer',     desc:'Added 3 or more focus subjects',     icon:BookOpen, bg:'var(--cyan)', fg:'var(--secondary-deep)', check: (s, u) => (u?.focus_subjects?.length || 0) >= 3 },
  { id:'consistent', name:'Consistent Learner',   desc:'Completed 25+ practice questions',   icon:Award, bg:'var(--pink-tint)', fg:'var(--pink-deep, #A85A82)', check: s => (s?.total_questions || 0) >= 25 },
  { id:'master',     name:'Topic Master',         desc:'Mastered a topic at 75%+ score',     icon:Trophy, bg:'var(--success-tint)', fg:'var(--success-deep)', check: s => (s?.topics_mastered || 0) >= 1 },
]

export default function ProfilePage() {
  const { user, updateUser, syncSubjects } = useAuth()
  const settings = useLocation().pathname === '/settings'
  const navigate = useNavigate()
  const [subjects, setSubjects] = useState(user?.focus_subjects || [])
  const [custom, setCustom] = useState('')
  const [validating, setValidating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [summary, setSummary] = useState(null)
  const [learningProgress, setLearningProgress] = useState(null)
  const [skillMastery, setSkillMastery] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [prefs, setPrefs] = useState({
    daily_minutes: user?.daily_minutes || 30,
    learning_goal: user?.learning_goal || null,
    preferred_style: user?.preferred_style || null,
    font_size: user?.font_size || 'medium',
  })
  const [notifyReminders, setNotifyReminders] = useState(() => {
    try { return localStorage.getItem('adaptiq-reminders') !== 'off' } catch { return true }
  })
  const [savingPrefs, setSavingPrefs] = useState(false)

  useEffect(() => {
    analyticsAPI.getSummary().then(r => setSummary(r.data)).catch(() => {})
    quizAPI.getLearningProgress().then(r => setLearningProgress(r.data)).catch(() => {})
    masteryAPI.getSkills().then(r => setSkillMastery(r.data)).catch(() => setSkillMastery([]))
    recommendationsAPI.getAll().then(r => setRecommendations(r.data || [])).catch(() => setRecommendations([]))
  }, [])

  useEffect(() => {
    if (user?.focus_subjects) setSubjects(user.focus_subjects)
  }, [user?.focus_subjects])

  const FONT_SIZES = { small:'14px', medium:'16px', large:'18px' }

  const savePrefs = async () => {
    setSavingPrefs(true)
    try {
      const res = await authAPI.updatePreferences(prefs)
      updateUser(res.data)
      document.documentElement.style.fontSize = FONT_SIZES[prefs.font_size] || '16px'
      try { localStorage.setItem('adaptiq-reminders', notifyReminders ? 'on' : 'off') } catch {}
      toast.success('Preferences saved!')
    } catch { toast.error('Failed to save preferences') }
    finally { setSavingPrefs(false) }
  }

  const prefChip = (active) => ({
    padding:'8px 15px', borderRadius:12, cursor:'pointer', fontFamily:'Source Sans 3,sans-serif',
    fontSize:'0.82rem', fontWeight: active ? 700 : 500, transition:'all 0.15s',
    border:`1.5px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
    background: active ? 'var(--lavender)' : 'var(--surface)',
    color: active ? 'var(--primary)' : 'var(--text)',
  })

  const persistSubjects = async (nextList, message) => {
    setSubjects(nextList)
    setSaving(true)
    try {
      const updated = await syncSubjects(nextList)
      setSubjects(updated.focus_subjects || nextList)
      if (message) toast.success(message)
    } catch {
      toast.error('Failed to sync subjects')
    } finally {
      setSaving(false)
    }
  }

  const toggle = (s) => {
    if (subjects.includes(s)) {
      if (subjects.length <= 1) { toast.error('Keep at least 1 focus subject'); return }
      persistSubjects(subjects.filter(x => x !== s), `"${s}" removed`)
    } else {
      if (subjects.length >= 8) { toast.error('Max 8 subjects'); return }
      persistSubjects([...subjects, s], `"${s}" added & synced`)
    }
  }

  const addCustom = async () => {
    const s = custom.trim()
    if (!s || subjects.some(x => x.toLowerCase() === s.toLowerCase())) { setCustom(''); return }
    if (subjects.length >= 8) { toast.error('Max 8 subjects'); return }
    setValidating(true)
    try {
      const res = await phi3API.validateSubject({ subject: s })
      if (res.data.valid) {
        const norm = res.data.normalized || s
        await persistSubjects([...subjects, norm], `"${norm}" added & synced across your rooms!`)
      } else {
        toast.error(res.data.message || `"${s}" is not a valid subject`)
      }
    } catch {
      if (/^[A-Za-z][A-Za-z\s\-]{1,50}$/.test(s)) {
        await persistSubjects([...subjects, s], `"${s}" added & synced`)
      } else { toast.error('Please enter a valid subject name') }
    } finally { setCustom(''); setValidating(false) }
  }

  const save = async () => {
    await persistSubjects(subjects, 'Focus subjects synced!')
  }

  const level = user?.level || 1
  const levelTitle = LEVEL_TITLES[Math.min(level, 10)] || 'Legend'
  const joinDate = user?.created_at ? new Date(user.created_at).toLocaleDateString(undefined, { month:'short', year:'numeric' }) : null

  return (
    <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}>
      <PageHeader icon={settings ? SlidersHorizontal : User} title={settings ? 'Settings' : 'Profile'}
        subtitle={settings
          ? 'Manage daily study targets, learning goals, notifications, and display settings.'
          : 'Your learning identity, achievements, focus subjects, and personal preferences.'}/>

      {!settings && (
        <>
          {/* Profile Header Banner */}
          <div className="soft-card" style={{
            background:'linear-gradient(120deg, var(--lavender) 0%, var(--info-tint) 100%)',
            padding:'1.5rem 1.65rem', marginBottom:'1.25rem',
            display:'flex', alignItems:'center', gap:18, flexWrap:'wrap', position:'relative', overflow:'hidden',
          }}>
            <div className="app-avatar" style={{ width:76, height:76, fontSize:'1.7rem', border:'3px solid var(--surface)', boxShadow:'var(--shadow-card)' }}>
              {user?.username?.[0]?.toUpperCase() || 'U'}
            </div>
            <div style={{ flex:1, minWidth:200 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                <h2 style={{ margin:0, fontSize:'1.45rem', fontWeight:800, fontFamily:"'Sora',sans-serif" }}>{user?.username}</h2>
                <Badge tone="lavender">Level {level} · {levelTitle}</Badge>
              </div>
              <div style={{ fontSize:'0.86rem', color:'var(--text-muted)', marginTop:3 }}>{user?.email}</div>
              <div style={{ display:'flex', gap:10, marginTop:10, flexWrap:'wrap', alignItems:'center' }}>
                <span style={pill}>{user?.xp || 0} XP</span>
                <span style={pill}>{user?.streak || 0}-day streak</span>
                {joinDate && (
                  <span style={{ ...pill, display:'inline-flex', alignItems:'center', gap:5 }}>
                    <Calendar size={12}/> Joined {joinDate}
                  </span>
                )}
              </div>
            </div>
            <div className="hidden-sm"><ProfileJourneyArt width={156} height={104}/></div>
            <Button variant="secondary" onClick={() => document.getElementById('preferences')?.scrollIntoView({ behavior:'smooth' })}>
              Edit Profile
            </Button>
          </div>

          {/* Profile Statistics */}
          <div className="grid-4" style={{ marginBottom:'1.25rem' }}>
            <StatCard tinted tone="purple" art={<TrophyMark/>} label="Total XP" value={Number(user?.xp || 0).toLocaleString()} sub={`Level ${level} · ${levelTitle}`}/>
            <StatCard tinted tone="warning" art={<FlameMark/>} label="Current Streak" value={`${user?.streak || 0} days`} sub="Consecutive active days"/>
            <StatCard tinted tone="success" art={<BadgeMark/>} label="Topics Mastered" value={summary?.topics_mastered ?? 0} sub="At 75% mastery or higher"/>
            <StatCard tinted tone="info" art={<TargetMark/>} label="Questions Answered" value={summary?.total_questions ?? 0} sub={`${summary?.overall_accuracy ?? 0}% overall accuracy`}/>
          </div>

          {/* Achievements Gallery */}
          <Card style={{ marginBottom:'1.25rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap', gap:8 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <Trophy size={18} color="var(--primary)"/>
                <h3 style={{ margin:0, fontSize:'1.02rem' }}>Achievements</h3>
              </div>
              <Badge tone="lavender">
                {ACHIEVEMENTS.filter(a => a.check(summary, user)).length}/{ACHIEVEMENTS.length} unlocked
              </Badge>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(175px, 1fr))', gap:12 }}>
              {ACHIEVEMENTS.map(a => {
                const earned = a.check(summary, user)
                return (
                  <div key={a.id} className={earned ? 'lift-card' : ''} style={{
                    padding:'14px', borderRadius:16,
                    background: earned ? a.bg : 'var(--bg)',
                    border:'1px solid var(--border)',
                    opacity: earned ? 1 : 0.62,
                    display:'flex', flexDirection:'column', gap:8,
                  }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                      <div style={{ width:38, height:38, borderRadius:12, background:'var(--surface)', display:'flex', alignItems:'center', justifyContent:'center', color: earned ? a.fg : 'var(--text-faint)' }}>
                        <a.icon size={19}/>
                      </div>
                      {!earned && <Lock size={13} color="var(--text-faint)"/>}
                    </div>
                    <div>
                      <div style={{ fontSize:'0.84rem', fontWeight:700, color:'var(--text)' }}>{a.name}</div>
                      <div style={{ fontSize:'0.73rem', color:'var(--text-muted)', marginTop:2, lineHeight:1.4 }}>{a.desc}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          {/* Learning Progress & Insights */}
          <Card style={{ marginBottom:'1.25rem' }}>
            <div style={{ fontSize:'1rem', fontWeight:700, color:'var(--text)', marginBottom:'1rem', display:'flex', alignItems:'center', gap:8 }}>
              <TrendingUp size={17} color="var(--primary)"/> Learning Progress & Insights
            </div>

            {learningProgress ? (
              <>
                <div style={{ marginBottom:'1.2rem' }}>
                  <div style={{ fontSize:'0.82rem', fontWeight:650, marginBottom:8 }}>Skill mastery estimates</div>
                  {skillMastery.length === 0 ? (
                    <div style={{ fontSize:'0.78rem', color:'var(--text-muted)' }}>No skill-labelled attempts yet.</div>
                  ) : (
                    <>
                      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))', gap:10 }}>
                        {skillMastery.map(item => (
                          <div key={item.skill_id} style={{ padding:'10px 14px', borderRadius:12, background:'var(--surface-alt)', border:'1px solid var(--border)' }}>
                            <div style={{ fontWeight:650 }}>{item.skill}</div>
                            <div style={{ fontSize:'0.86rem', marginTop:4 }}>{Math.round(item.mastery_probability * 100)}% estimated mastery</div>
                            <div style={{ fontSize:'0.72rem', color:'var(--text-muted)', marginTop:3 }}>{item.attempts} attempts · {item.data_sufficiency} · trend {item.trend}</div>
                            <div style={{ fontSize:'0.68rem', color:'var(--text-faint)', marginTop:3 }}>Estimate, not a guaranteed measure</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ display:'flex', gap:12, flexWrap:'wrap', marginTop:10, fontSize:'0.78rem' }}>
                        <span><strong>Strong concepts:</strong> {skillMastery.filter(x => x.mastery_probability >= 0.75).map(x => x.skill).join(', ') || 'Not enough evidence'}</span>
                        <span><strong>Needs more practice:</strong> {skillMastery.filter(x => x.mastery_probability < 0.5).map(x => x.skill).join(', ') || 'None identified'}</span>
                      </div>
                    </>
                  )}
                </div>
                {recommendations.length > 0 && (
                  <div style={{ marginBottom:'1.2rem' }}>
                    <div style={{ fontSize:'0.82rem', fontWeight:650, marginBottom:8 }}>Recommended activities</div>
                    {recommendations.slice(0,3).map(item => (
                      <button key={item.id} onClick={() => navigate(item.action_url || '/quiz')} style={{ width:'100%', textAlign:'left', padding:'10px 14px', borderRadius:12, background:'var(--surface-alt)', border:'1px solid var(--border)', marginBottom:8, cursor:'pointer' }}>
                        <div style={{ fontWeight:650 }}>{item.topic} · {item.type}</div>
                        <div style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginTop:3 }}>{item.reason}</div>
                      </button>
                    ))}
                  </div>
                )}
                {/* Overall Progress */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(140px, 1fr))', gap:12, marginBottom:'1.2rem' }}>
                  <div style={{ padding:'12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                    <div style={{ fontSize:'0.73rem', color:'var(--text-muted)', marginBottom:4 }}>Questions Answered</div>
                    <div style={{ fontSize:'1.2rem', fontWeight:700, color:'var(--text)' }}>{learningProgress.overall.attempts}</div>
                  </div>
                  <div style={{ padding:'12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                    <div style={{ fontSize:'0.73rem', color:'var(--text-muted)', marginBottom:4 }}>Overall Accuracy</div>
                    <div style={{ fontSize:'1.2rem', fontWeight:700, color:'var(--text)' }}>{Math.round(learningProgress.overall.accuracy * 100)}%</div>
                  </div>
                  <div style={{ padding:'12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                    <div style={{ fontSize:'0.73rem', color:'var(--text-muted)', marginBottom:4 }}>Avg Mastery</div>
                    <div style={{ fontSize:'1.2rem', fontWeight:700, color:'var(--text)' }}>{learningProgress.overall.avg_mastery}%</div>
                  </div>
                  <div style={{ padding:'12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
                    <div style={{ fontSize:'0.73rem', color:'var(--text-muted)', marginBottom:4 }}>Topics Practiced</div>
                    <div style={{ fontSize:'1.2rem', fontWeight:700, color:'var(--text)' }}>{learningProgress.overall.topics_practiced}</div>
                  </div>
                </div>

                {/* Topics */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))', gap:12, marginBottom:'1.2rem' }}>
                  {learningProgress.topics.strong.length > 0 && (
                    <div>
                      <div style={{ fontSize:'0.75rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Strong Topics</div>
                      <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                        {learningProgress.topics.strong.map(t => (
                          <Badge key={t} tone="success">{t}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {learningProgress.topics.weak.length > 0 && (
                    <div>
                      <div style={{ fontSize:'0.75rem', fontWeight:650, color:'var(--text-muted)', marginBottom:6 }}>Needs Practice</div>
                      <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                        {learningProgress.topics.weak.map(t => (
                          <Badge key={t} tone="warning">{t}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Insights */}
                <div style={{ padding:'12px 14px', borderRadius:12, background:'var(--lavender)', border:'1px solid var(--border)' }}>
                  <div style={{ fontSize:'0.82rem', fontWeight:650, color:'var(--text)', marginBottom:8, display:'flex', alignItems:'center', gap:6 }}>
                    <Brain size={14} color="var(--primary)"/> Personalized Insights
                  </div>
                  <ul style={{ margin:0, paddingLeft:18, fontSize:'0.8rem', color:'var(--text)', lineHeight:1.6 }}>
                    {learningProgress.insights.map((insight, i) => (
                      <li key={i}>{insight}</li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <div style={{ padding:'2rem', textAlign:'center', color:'var(--text-muted)', fontSize:'0.85rem' }}>
                Loading learning progress...
              </div>
            )}
          </Card>

          {/* Focus Subjects */}
          <Card style={{ marginBottom:'1.25rem' }}>
            <div style={{ fontSize:'1rem', fontWeight:700, color:'var(--text)', marginBottom:'1rem', display:'flex', alignItems:'center', gap:8 }}>
              <Brain size={17} color="var(--primary)"/> Focus Subjects
              <Badge tone="neutral" style={{ marginLeft:'auto' }}>{subjects.length}/8 selected</Badge>
            </div>

            <div style={{ fontSize:'0.75rem', fontWeight:700, color:'var(--text-faint)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:8 }}>Quick Add</div>
            <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginBottom:'1.2rem' }}>
              {SUGGESTED.filter(s=>!subjects.includes(s)).slice(0,12).map(s=>(
                <button key={s} onClick={()=>toggle(s)} style={{ padding:'6px 13px', borderRadius:999, border:'1px solid var(--border)', background:'var(--bg)', color:'var(--text-muted)', fontSize:'0.78rem', cursor:'pointer', fontWeight:550 }}>
                  + {s}
                </button>
              ))}
            </div>

            <div style={{ fontSize:'0.75rem', fontWeight:700, color:'var(--text-faint)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:8 }}>Add Custom Subject</div>
            <div style={{ display:'flex', gap:8, marginBottom:'1.2rem' }}>
              <input value={custom} onChange={e=>setCustom(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addCustom()}
                placeholder="Enter any subject (AI validated)..."
                style={{ flex:1, padding:'10px 14px', borderRadius:12, border:'1.5px solid var(--border)', fontSize:'0.86rem', fontFamily:'Source Sans 3,sans-serif', color:'var(--text)', background:'var(--bg)', outline:'none' }}/>
              <Button onClick={addCustom} disabled={validating||!custom.trim()}>
                {validating ? 'Checking…' : <><Sparkles size={14}/> Add</>}
              </Button>
            </div>

            {subjects.length > 0 && (
              <>
                <div style={{ fontSize:'0.75rem', fontWeight:700, color:'var(--text-faint)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:8 }}>Your Subjects</div>
                <div style={{ display:'flex', flexWrap:'wrap', gap:8, marginBottom:'1.2rem' }}>
                  <AnimatePresence>
                    {subjects.map(s=>(
                      <motion.div key={s} initial={{ scale:0.85, opacity:0 }} animate={{ scale:1, opacity:1 }} exit={{ scale:0.85, opacity:0 }}
                        style={{ display:'flex', alignItems:'center', gap:7, padding:'6px 13px', background:'var(--lavender)', border:'1px solid var(--border-strong)', borderRadius:999, fontSize:'0.8rem', fontWeight:700, color:'var(--primary)' }}>
                        {s}
                        <button onClick={()=>{
                          if (subjects.length <= 1) { toast.error('Keep at least 1 focus subject'); return }
                          persistSubjects(subjects.filter(x=>x!==s), `"${s}" removed`)
                        }} aria-label={`Remove ${s}`} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text-faint)', padding:0, display:'flex' }}>
                          <X size={13}/>
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </>
            )}

            <div style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
              <Button size="sm" variant="soft" onClick={save} disabled={saving}>
                {saving ? 'Syncing…' : <><Save size={14}/> Sync Subjects</>}
              </Button>
              <span style={{ fontSize:'0.76rem', color:'var(--text-muted)' }}>
                Changes automatically update Study Rooms, Dashboard, and AI Quiz.
              </span>
            </div>
          </Card>
        </>
      )}

      {/* Learning & Display Preferences */}
      <Card id="preferences">
        <div style={{ fontSize:'1rem', fontWeight:700, color:'var(--text)', marginBottom:'1.1rem', display:'flex', alignItems:'center', gap:8 }}>
          <SlidersHorizontal size={17} color="var(--primary)"/> {settings ? 'Account & Learning Preferences' : 'Learning Preferences'}
        </div>

        <div style={{ marginBottom:'1.15rem' }}>
          <div style={{ fontSize:'0.82rem', fontWeight:650, color:'var(--text)', marginBottom:8 }}>Learning goal</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {GOALS.map(g => (
              <button key={g.v} onClick={() => setPrefs(p => ({ ...p, learning_goal: p.learning_goal === g.v ? null : g.v }))} style={prefChip(prefs.learning_goal === g.v)}>
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom:'1.15rem' }}>
          <div style={{ fontSize:'0.82rem', fontWeight:650, color:'var(--text)', marginBottom:8 }}>Daily study target</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {[15,30,45,60,90].map(m=>(
              <button key={m} onClick={()=>setPrefs(p=>({...p,daily_minutes:m}))} style={prefChip(prefs.daily_minutes===m)}>{m} min</button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom:'1.15rem' }}>
          <div style={{ fontSize:'0.82rem', fontWeight:650, color:'var(--text)', marginBottom:8 }}>Preferred learning style</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {[['visual','Visual'],['reading','Reading'],['practice','Practice']].map(([v,l])=>(
              <button key={v} onClick={()=>setPrefs(p=>({...p,preferred_style:p.preferred_style===v?null:v}))} style={prefChip(prefs.preferred_style===v)}>{l}</button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom:'1.15rem' }}>
          <div style={{ fontSize:'0.82rem', fontWeight:650, color:'var(--text)', marginBottom:8 }}>Text size</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {[['small','Small'],['medium','Medium'],['large','Large']].map(([v,l])=>(
              <button key={v} onClick={()=>{setPrefs(p=>({...p,font_size:v}));document.documentElement.style.fontSize=FONT_SIZES[v]}} style={prefChip(prefs.font_size===v)}>{l}</button>
            ))}
          </div>
        </div>

        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap', padding:'12px 14px', borderRadius:14, background:'var(--bg)', border:'1px solid var(--border)', marginBottom:'1.25rem' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <Bell size={16} color="var(--primary)"/>
            <div>
              <div style={{ fontSize:'0.84rem', fontWeight:650, color:'var(--text)' }}>Study streak reminders</div>
              <div style={{ fontSize:'0.74rem', color:'var(--text-muted)' }}>Show daily goal &amp; streak alerts in the top bar</div>
            </div>
          </div>
          <input type="checkbox" checked={notifyReminders} onChange={e => setNotifyReminders(e.target.checked)} style={{ accentColor:'var(--primary)', width:18, height:18, cursor:'pointer' }}/>
        </div>

        {settings && (
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap', padding:'12px 14px', borderRadius:14, background:'var(--bg)', border:'1px solid var(--border)', marginBottom:'1.25rem' }}>
            <div>
              <div style={{ fontSize:'0.84rem', fontWeight:650, color:'var(--text)' }}>Appearance</div>
              <div style={{ fontSize:'0.74rem', color:'var(--text-muted)' }}>Switch between light pastel and dark mode</div>
            </div>
            <ThemeToggle/>
          </div>
        )}

        <Button onClick={savePrefs} disabled={savingPrefs}>
          {savingPrefs ? 'Saving…' : <><Save size={14}/> Save Preferences</>}
        </Button>
      </Card>
    </motion.div>
  )
}

const pill = {
  fontSize:'0.76rem', fontWeight:700, background:'var(--surface)', color:'var(--primary)',
  borderRadius:999, padding:'4px 11px', border:'1px solid var(--border)',
}
