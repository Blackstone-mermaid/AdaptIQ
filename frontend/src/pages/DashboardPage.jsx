import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { analyticsAPI, recommendationsAPI, roomsAPI, revisionsAPI } from '../services/api'
import {
  ComposedChart, Area, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts'
import { Target, Play, ChevronRight, Sparkles, TrendingUp, BookOpen, Calendar } from 'lucide-react'
import { motion } from 'framer-motion'
import { ProgressRing, Button, EmptyState, StatCard, Badge, PageSkeleton, Card } from '../components/ui'
import { StudyScene, SubjectArt, subjectPalette, FlameMark, TargetMark, TrophyMark, BadgeMark, AiSpark, EmptyLearn } from '../components/illustrations'

export default function DashboardPage() {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [recs, setRecs] = useState([])
  const [rooms, setRooms] = useState([])
  const [revisions, setRevisions] = useState([])
  const [chartView, setChartView] = useState('combined') // combined | accuracy | questions | xp
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      refreshUser().catch(() => null),
      analyticsAPI.getSummary(),
      recommendationsAPI.getAll().catch(() => ({ data: [] })),
      revisionsAPI.getAll().catch(() => ({ data: [] })),
      roomsAPI.list().catch(() => ({ data: { rooms: [] } })),
    ])
      .then(([, s, r, rv, rm]) => {
        setSummary(s.data)
        setRecs(r.data || [])
        setRevisions(rv.data || [])
        setRooms(rm.data?.rooms || [])
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [refreshUser])

  if (loading) return <PageSkeleton cards={4}/>

  const focusSubjects = user?.focus_subjects || []
  const chartData = (summary?.daily_stats?.slice(-7) || []).map(d => ({
    day: d.date.slice(5),
    fullDate: d.date,
    accuracy: (d.questions_attempted || 0) > 0 ? Math.round(d.accuracy || 0) : null,
    questions: d.questions_attempted || 0,
    xp: d.xp_earned || 0,
  }))

  const roomBySubject = new Map(rooms.map(r => [(r.subject || r.name).toLowerCase(), r]))

  const focusSubjectStats = focusSubjects.map(subj => {
    const found = (summary?.top_subjects || []).find(s => s.topic.toLowerCase() === subj.toLowerCase())
    const room = roomBySubject.get(subj.toLowerCase())
    return {
      name: subj,
      mastery: found?.mastery ?? room?.room_mastery ?? 0,
      attempts: found?.attempts || 0,
      accuracy: found?.accuracy || 0,
      roomId: room?.id || null,
      topicCount: room?.topic_count || 0,
    }
  })

  let lastCtx = null
  try {
    const raw = localStorage.getItem('adaptIQ:lastContext')
    if (raw) { const c = JSON.parse(raw); if (c && Date.now() - (c.at || 0) < 7 * 864e5) lastCtx = c }
  } catch {}

  const todayStats = summary?.daily_stats?.[summary.daily_stats.length - 1]
  const goalMin = user?.daily_minutes || 30
  const studiedSec = todayStats?.time_spent || 0
  const goalPct = Math.min(100, Math.round((studiedSec / (goalMin * 60)) * 100))
  const goalDone = goalPct >= 100

  const firstName = user?.username?.split(' ')[0] || 'there'
  const level = summary?.level || user?.level || 1
  const xp = summary?.xp ?? user?.xp ?? 0
  const xpStart = (level - 1) * 500
  const xpNeed = level * 500
  const xpPct = Math.min(100, Math.max(0, Math.round(((xp - xpStart) / Math.max(1, xpNeed - xpStart)) * 100)))
  const continueCards = (focusSubjectStats.length ? focusSubjectStats : (summary?.top_subjects || []).map(s => {
    const room = roomBySubject.get(s.topic.toLowerCase())
    return {
      name: s.topic,
      mastery: s.mastery || 0,
      attempts: s.attempts || 0,
      accuracy: s.accuracy || 0,
      roomId: room?.id || null,
      topicCount: room?.topic_count || 0,
    }
  })).slice(0, 6)

  const recLine = recs[0] ? `${recs[0].topic} · ${recs[0].type}` : null
  const activeDaysData = chartData.filter(d => d.accuracy != null)
  const accuracyDelta = activeDaysData.length >= 2
    ? activeDaysData.at(-1).accuracy - activeDaysData.at(-2).accuracy
    : null
  const weak = summary?.weak_topics || []
  const recent = [...(summary?.daily_stats || [])].filter(d => (d.questions_attempted || 0) > 0).slice(-4).reverse()
  const totalTrackedTopics = Math.max(summary?.top_subjects?.length || 0, summary?.topics_mastered || 0, 1)
  const masteredPct = summary?.topics_mastered ? Math.min(100, Math.round((summary.topics_mastered / totalTrackedTopics) * 100)) : 0
  const hasAnyActivity = chartData.some(d => d.questions > 0 || d.xp > 0)

  return (
    <motion.div initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }}>
      {/* Executive Welcome Banner */}
      <section className="soft-card" style={{
        display:'grid', gridTemplateColumns:'minmax(0,1fr) auto', gap:20, alignItems:'center',
        padding:'1.5rem 1.75rem', marginBottom:18, overflow:'hidden',
        background:'linear-gradient(120deg, var(--lavender) 0%, var(--surface) 62%, var(--info-tint) 115%)',
      }}>
        <div>
          <div style={{ display:'inline-flex', alignItems:'center', gap:6, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:999, padding:'3px 11px', fontSize:'0.72rem', fontWeight:600, color:'var(--primary)', marginBottom:10 }}>
            <Sparkles size={12}/> Personalized Learning Workspace
          </div>
          <h1 style={{ margin:'0 0 6px', fontSize:'clamp(1.35rem, 2vw, 1.7rem)', color:'var(--text)' }}>
            Welcome back, {firstName}
          </h1>
          <p style={{ margin:0, color:'var(--text-soft)', fontSize:'0.9rem', maxWidth:560, lineHeight:1.55 }}>
            {recLine || (focusSubjects.length
              ? `Continue building mastery in ${focusSubjects[0]}. Consistent, focused sessions strengthen long-term retention.`
              : 'Select a subject and open a study room. AdaptIQ calibrates quizzes and notes to your pace.')}
          </p>
          <div style={{ display:'flex', gap:10, marginTop:18, flexWrap:'wrap', alignItems:'center' }}>
            <Button onClick={() => lastCtx ? navigate(`/topics/${lastCtx.topicId}`) : navigate('/rooms')}>
              <Play size={15}/> Continue Learning
            </Button>
            <Button variant="secondary" onClick={() => navigate('/quiz')}>AI Quiz</Button>
            {lastCtx && (
              <span style={{ fontSize:'0.78rem', color:'var(--text-muted)', fontWeight:500 }}>
                Resume: <strong style={{ color:'var(--text)' }}>{lastCtx.topicName}</strong>
              </span>
            )}
          </div>
        </div>
        <div className="hidden-sm"><StudyScene width={215} height={142}/></div>
      </section>

      {/* 4 Learning Overview Cards */}
      <div className="grid-4" style={{ marginBottom:20 }}>
        <StatCard
          tone="warning"
          art={<FlameMark/>}
          label="Learning Streak"
          value={`${user?.streak || 0} days`}
          sub={(user?.streak || 0) > 0 ? 'Active streak — keep it going today' : 'Complete a quiz to begin your streak'}
        />
        <StatCard
          tone="success"
          art={<BadgeMark/>}
          label="Topics Mastered"
          value={summary?.topics_mastered || 0}
          sub="Topics at 75%+ mastery threshold"
          bar={masteredPct}
        />
        <StatCard
          tone="info"
          art={<TargetMark/>}
          label="Quiz Accuracy"
          value={`${summary?.overall_accuracy || 0}%`}
          sub={
            <span style={{ display:'inline-flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span className="tabular-nums">{summary?.total_correct || 0}/{summary?.total_questions || 0} correct</span>
              {accuracyDelta != null && (
                <Badge tone={accuracyDelta >= 0 ? 'success' : 'warning'} style={{ padding:'2px 7px', fontSize:'0.68rem' }}>
                  <TrendingUp size={10}/> {accuracyDelta >= 0 ? `+${accuracyDelta}%` : `${accuracyDelta}%`}
                </Badge>
              )}
            </span>
          }
        />
        <StatCard
          tone="purple"
          art={<TrophyMark/>}
          label="Learning XP"
          value={Number(xp).toLocaleString()}
          sub={
            <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
              <Badge tone="lavender" style={{ padding:'1px 7px', fontSize:'0.68rem' }}>Lv {level}</Badge>
              <span className="tabular-nums">{xpPct}% to Level {level + 1}</span>
            </span>
          }
          bar={xpPct}
        />
      </div>

      {/* Continue Learning Horizontal Subject Cards */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:12 }}>
        <div>
          <h2 style={{ margin:0, fontSize:'1.05rem', color:'var(--text)' }}>Your Subjects</h2>
          <p style={{ margin:'2px 0 0', fontSize:'0.79rem', color:'var(--text-muted)' }}>Synced across your study rooms and adaptive quizzes</p>
        </div>
        <button onClick={() => navigate('/rooms')} style={linkBtn}>All study rooms <ChevronRight size={14}/></button>
      </div>

      {continueCards.length === 0 ? (
        <div style={{ marginBottom:20 }}>
          <EmptyState illustration={<EmptyLearn/>} title="No subjects yet"
            message="Add a focus subject on your profile or in Study Rooms to get started."
            action={<Button onClick={() => navigate('/rooms')}>Open Study Rooms</Button>}/>
        </div>
      ) : (
        <div className="h-row" style={{ marginBottom:20 }}>
          {continueCards.map(s => {
            const pal = subjectPalette(s.name)
            const masteryPct = Math.min(100, Math.round(s.mastery))
            const isLastRoom = lastCtx && (lastCtx.roomId === s.roomId || lastCtx.roomName === s.name)
            const handleContinue = () => {
              if (isLastRoom && lastCtx.topicId) navigate(`/topics/${lastCtx.topicId}`)
              else if (s.roomId) navigate(`/rooms/${s.roomId}`)
              else navigate(`/rooms?create=${encodeURIComponent(s.name)}`)
            }
            return (
              <article key={s.name} className="lift-card soft-card"
                onClick={handleContinue}
                style={{
                  minWidth:245, flex:'1 0 245px', padding:'1.15rem 1.2rem',
                  cursor:'pointer', display:'flex', flexDirection:'column',
                  borderTop:`3px solid ${pal.solidDeep}`,
                }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10 }}>
                  <SubjectArt subject={s.name} width={44} height={44}/>
                  <span className="tabular-nums" style={{ fontSize:'0.73rem', fontWeight:650, color: pal.deep, background: pal.bg, padding:'3px 9px', borderRadius:999 }}>
                    {masteryPct}% mastery
                  </span>
                </div>
                <h3 style={{ margin:'12px 0 3px', fontSize:'1rem', color:'var(--text)' }}>{s.name}</h3>
                <p style={{ margin:'0 0 12px', fontSize:'0.78rem', color:'var(--text-muted)', lineHeight:1.45 }}>
                  {isLastRoom
                    ? `Last studied: ${lastCtx.topicName}`
                    : s.roomId
                      ? `${s.topicCount} topic${s.topicCount !== 1 ? 's' : ''} in room`
                      : 'No study room created yet'}
                </p>
                <div style={{ height:5, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden', marginBottom:14, marginTop:'auto' }}>
                  <div style={{ width:`${masteryPct}%`, height:'100%', background: pal.solidDeep, borderRadius:99, transition:'width 500ms ease' }}/>
                </div>
                <Button size="sm" variant={s.roomId ? 'soft' : 'secondary'} onClick={(e) => { e.stopPropagation(); handleContinue() }}
                  style={{ alignSelf:'flex-start' }}>
                  {s.roomId ? 'Continue' : 'Create Room'} <ChevronRight size={14}/>
                </Button>
              </article>
            )
          })}
        </div>
      )}

      {/* Bottom Section: Clean Activity Chart + Goals / Recommendations / Recent Quiz */}
      <div className="grid-2">
        <Card style={{ padding:'1.3rem 1.4rem', display:'flex', flexDirection:'column' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:14, flexWrap:'wrap', gap:10 }}>
            <div>
              <h2 style={{ margin:0, fontSize:'1.02rem' }}>Weekly Learning Activity</h2>
              <p style={{ margin:'2px 0 0', fontSize:'0.77rem', color:'var(--text-muted)' }}>
                {chartView === 'combined' && 'Accuracy trend (line) & questions answered (bars) over last 7 days'}
                {chartView === 'accuracy' && 'Quiz accuracy % on days with completed questions'}
                {chartView === 'questions' && 'Total questions practiced per day'}
                {chartView === 'xp' && 'Daily XP earned across sessions'}
              </p>
            </div>
            <div className="tab-bar" style={{ padding:3 }}>
              {[
                ['combined','Overview'],
                ['accuracy','Accuracy'],
                ['questions','Questions'],
                ['xp','XP'],
              ].map(([k, lbl]) => (
                <button key={k} onClick={() => setChartView(k)} className={`tab-pill${chartView === k ? ' active' : ''}`}
                  style={{ padding:'4px 10px', fontSize:'0.73rem' }}>
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {hasAnyActivity ? (
            <div style={{ flex:1, minHeight:240 }}>
              <ResponsiveContainer width="100%" height={245}>
                <ComposedChart data={chartData} margin={{ top:8, right:8, left:-12, bottom:0 }}>
                  <defs>
                    <linearGradient id="dashAccGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#5846B8" stopOpacity={0.22}/>
                      <stop offset="95%" stopColor="#5846B8" stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false}/>
                  <XAxis dataKey="day" tick={{ fontSize:11, fill:'var(--text-faint)' }} axisLine={false} tickLine={false}/>
                  {(chartView === 'combined' || chartView === 'accuracy') && (
                    <YAxis yAxisId="pct" domain={[0, 100]} tickFormatter={v => `${v}%`}
                      tick={{ fontSize:11, fill:'var(--text-faint)' }} axisLine={false} tickLine={false}/>
                  )}
                  {(chartView === 'combined' || chartView === 'questions') && (
                    <YAxis yAxisId="qty" orientation={chartView === 'combined' ? 'right' : 'left'} allowDecimals={false}
                      tick={{ fontSize:11, fill:'var(--text-faint)' }} axisLine={false} tickLine={false}/>
                  )}
                  {chartView === 'xp' && (
                    <YAxis yAxisId="xp" allowDecimals={false}
                      tick={{ fontSize:11, fill:'var(--text-faint)' }} axisLine={false} tickLine={false}/>
                  )}
                  <Tooltip content={<ActivityTooltip/>}/>
                  {(chartView === 'combined' || chartView === 'questions') && (
                    <Bar yAxisId="qty" dataKey="questions" name="Questions" fill="#18B6B5" fillOpacity={chartView === 'combined' ? 0.35 : 0.85} radius={[6,6,0,0]} barSize={22}/>
                  )}
                  {(chartView === 'combined' || chartView === 'accuracy') && (
                    <Area yAxisId="pct" connectNulls type="monotone" dataKey="accuracy" name="Accuracy %"
                      stroke="#5846B8" strokeWidth={2.5} fill="url(#dashAccGrad)"
                      dot={{ r:4, fill:'#5846B8', strokeWidth:2, stroke:'#fff' }} activeDot={{ r:6 }}/>
                  )}
                  {chartView === 'xp' && (
                    <Bar yAxisId="xp" dataKey="xp" name="XP Earned" fill="#5846B8" radius={[6,6,0,0]} barSize={24}/>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
              {chartView === 'combined' && (
                <div style={{ display:'flex', gap:16, justifyContent:'center', marginTop:6, fontSize:'0.74rem', color:'var(--text-muted)' }}>
                  <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
                    <span style={{ width:10, height:3, background:'#5846B8', borderRadius:99 }}/> Accuracy % (left axis)
                  </span>
                  <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
                    <span style={{ width:10, height:10, background:'#18B6B5', opacity:0.45, borderRadius:3 }}/> Questions (right axis)
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div style={{ flex:1, minHeight:240, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column', gap:8 }}>
              <EmptyLearn width={120} height={88}/>
              <span style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>Complete a quiz to see your weekly activity.</span>
              <Button size="sm" variant="soft" onClick={() => navigate('/quiz')}>Take first quiz</Button>
            </div>
          )}
        </Card>

        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          <Card style={{ padding:'1.15rem 1.25rem', display:'flex', gap:14, alignItems:'center' }}>
            <ProgressRing value={goalPct} size={64} stroke={6} color={goalDone ? 'var(--success)' : 'var(--primary)'}>
              <span className="tabular-nums" style={{ fontSize:'0.8rem', fontWeight:700 }}>{goalPct}%</span>
            </ProgressRing>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8 }}>
                <h2 style={{ margin:0, fontSize:'0.96rem' }}>{goalDone ? 'Daily goal complete' : 'Daily study target'}</h2>
                <Target size={15} color="var(--primary)"/>
              </div>
              <p style={{ margin:'3px 0 0', fontSize:'0.79rem', color:'var(--text-muted)', lineHeight:1.45 }}>
                <span className="tabular-nums">{Math.round(studiedSec / 60)} of {goalMin} min</span> logged today.
                {weak.length ? ` Focus next on ${weak.slice(0, 2).join(' and ')}.` : ''}
              </p>
            </div>
          </Card>

          <Card style={{ padding:'1.15rem 1.25rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', marginBottom:8 }}>
              <h2 style={{ margin:0, fontSize:'0.96rem' }}>Revision schedule</h2>
              <Calendar size={14} color="var(--text-faint)"/>
            </div>
            {revisions.length === 0 ? (
              <p style={{ margin:0, fontSize:'0.81rem', color:'var(--text-muted)' }}>No revisions scheduled.</p>
            ) : revisions.slice(0, 4).map(item => (
              <button key={item.id} onClick={() => navigate('/quiz')} style={{ display:'flex', justifyContent:'space-between', width:'100%', border:'1px solid var(--border)', background:'var(--bg)', borderRadius:10, padding:'8px 10px', marginTop:6, cursor:'pointer' }}>
                <span style={{ fontSize:'0.8rem', fontWeight:650 }}>{item.skill}</span>
                <span style={{ fontSize:'0.72rem', color:item.overdue ? 'var(--danger)' : 'var(--text-muted)' }}>{item.status === 'completed' ? 'Completed' : item.overdue ? 'Overdue' : item.due ? 'Due' : new Date(item.next_review).toLocaleDateString()}</span>
              </button>
            ))}
          </Card>

          <Card style={{ padding:'1.15rem 1.25rem' }}>
            <div style={{ display:'flex', gap:10, alignItems:'center', marginBottom:8 }}>
              <AiSpark width={36} height={36}/>
              <div>
                <h2 style={{ margin:0, fontSize:'0.96rem' }}>Recommended Next</h2>
                <div style={{ fontSize:'0.73rem', color:'var(--text-muted)' }}>Adaptive suggestions from your performance</div>
              </div>
            </div>
            {recs.length === 0 ? (
              <p style={{ margin:0, fontSize:'0.81rem', color:'var(--text-muted)' }}>Recommendations appear after a few quiz answers.</p>
            ) : recs.slice(0, 3).map((r, i) => (
              <button key={r.id || i} onClick={() => {
                if (r.id) recommendationsAPI.act(r.id, 'accepted').catch(() => {})
                navigate(r.topic ? `/quiz?subject=${encodeURIComponent(r.topic)}` : '/quiz')
              }} style={{
                display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, width:'100%', textAlign:'left',
                background:'var(--bg)', border:'1px solid var(--border)', borderRadius:12, padding:'8px 11px', marginTop:8, cursor:'pointer',
              }}>
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:'0.81rem', color:'var(--text)', fontWeight:600 }}>{r.topic} · {r.type}</div>
                  {r.reason && <div style={{ fontSize:'0.71rem', color:'var(--text-muted)', marginTop:2 }}>{r.reason}</div>}
                </div>
                <ChevronRight size={14} color="var(--primary)" style={{ flexShrink:0 }}/>
              </button>
            ))}
          </Card>

          <Card style={{ padding:'1.15rem 1.25rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <h2 style={{ margin:0, fontSize:'0.96rem' }}>Recent Quiz Sessions</h2>
              <BookOpen size={14} color="var(--text-faint)"/>
            </div>
            {recent.length === 0 ? (
              <p style={{ margin:0, fontSize:'0.81rem', color:'var(--text-muted)' }}>No quiz sessions recorded yet.</p>
            ) : recent.map(d => (
              <div key={d.date} className="tabular-nums" style={{ display:'flex', justifyContent:'space-between', alignItems:'center', fontSize:'0.81rem', padding:'7px 0', borderTop:'1px solid var(--border)' }}>
                <span style={{ color:'var(--text-muted)' }}>{d.date}</span>
                <span style={{ fontWeight:650, color:'var(--text)' }}>
                  {d.questions_attempted || 0} Q · <span style={{ color: (d.accuracy || 0) >= 70 ? 'var(--success-deep)' : 'var(--primary)' }}>{Math.round(d.accuracy || 0)}%</span>
                </span>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </motion.div>
  )
}

function ActivityTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div style={{
      background:'var(--surface)', border:'1px solid var(--border-strong)', borderRadius:12,
      padding:'9px 12px', boxShadow:'var(--shadow-lift)', fontSize:'0.78rem', color:'var(--text)',
    }}>
      <div style={{ fontWeight:700, marginBottom:4 }}>{row.fullDate}</div>
      <div className="tabular-nums" style={{ color:'var(--primary)' }}>
        Accuracy: <strong>{row.accuracy != null ? `${row.accuracy}%` : 'No quiz'}</strong>
      </div>
      <div className="tabular-nums" style={{ color:'var(--secondary-deep)' }}>
        Questions: <strong>{row.questions}</strong>
      </div>
      <div className="tabular-nums" style={{ color:'var(--text-muted)' }}>
        XP Earned: <strong>+{row.xp}</strong>
      </div>
    </div>
  )
}

const linkBtn = {
  background:'none', border:'none', color:'var(--primary)', fontWeight:650, cursor:'pointer',
  display:'inline-flex', alignItems:'center', gap:2, fontFamily:'inherit', fontSize:'0.83rem',
}
