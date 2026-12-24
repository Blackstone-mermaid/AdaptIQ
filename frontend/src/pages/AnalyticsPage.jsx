import { useState, useEffect } from 'react'
import { analyticsAPI } from '../services/api'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Cell, RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
} from 'recharts'
import { motion } from 'framer-motion'
import { TrendingUp, AlertTriangle, Target, Trophy, Flame, Lightbulb, Brain, BarChart3, BrainCircuit, ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHeader, Card, StatCard, Badge, PageSkeleton } from '../components/ui'
import { GrowthArt, AiSpark, EmptyLearn, subjectPalette } from '../components/illustrations'

const COLORS = ['var(--chart-1)','var(--chart-2)','var(--chart-3)','var(--chart-4)','var(--chart-5)','var(--chart-6)','var(--chart-7)','var(--chart-8)']

export default function AnalyticsPage() {
  const [summary, setSummary] = useState(null)
  const [mastery, setMastery] = useState([])
  const [heatmap, setHeatmap] = useState({})
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState('7d') // 7d | 14d
  const [topicFilter, setTopicFilter] = useState('all')

  const [viewMonth, setViewMonth] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December']

  const prevMonth = () => {
    setViewMonth(v => {
      const m = v.month - 1
      if (m < 0) return { year: v.year - 1, month: 11 }
      return { year: v.year, month: m }
    })
  }

  const nextMonth = () => {
    setViewMonth(v => {
      const m = v.month + 1
      if (m > 11) return { year: v.year + 1, month: 0 }
      return { year: v.year, month: m }
    })
  }

  useEffect(() => {
    Promise.all([analyticsAPI.getSummary(), analyticsAPI.getMastery(), analyticsAPI.getHeatmap()])
      .then(([s,m,h]) => { setSummary(s.data); setMastery(m.data); setHeatmap(h.data) })
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <PageSkeleton cards={4}/>

  const rawDaily = summary?.daily_stats || []
  const slicedDaily = range === '7d' ? rawDaily.slice(-7) : rawDaily
  const chartData = slicedDaily.map(d => ({
    day: d.date.slice(5),
    accuracy: (d.questions_attempted || 0) > 0 ? Math.round(d.accuracy || 0) : null,
    questions: d.questions_attempted || 0,
    xp: d.xp_earned || 0,
    topics: d.topics_studied || [],
  }))

  const filteredTraceData = topicFilter === 'all'
    ? chartData
    : chartData.map(d => {
        const studied = d.topics.some(t => String(t).toLowerCase() === topicFilter.toLowerCase())
        return { ...d, accuracy: studied ? d.accuracy : null, questions: studied ? d.questions : 0 }
      })

  const topSubjects = (summary?.top_subjects||[]).slice(0,8)
  const practiced = mastery.filter(m => m.attempts > 0)
  const masteryAvg = practiced.length ? Math.round(practiced.reduce((a, m) => a + (m.mastery_score || 0), 0) / practiced.length) : 0
  const activeDays = Object.values(heatmap).filter(v => v > 0).length

  const radarData = practiced.slice(0,7).map(m=>({
    topic: m.topic.length>10?m.topic.slice(0,10)+'…':m.topic,
    mastery: Math.round(m.mastery_score),
    retention: Math.round(m.retention_score),
  }))

  const insights = [
    (summary?.overall_accuracy>=70)
      ? { icon:TrendingUp, text:`Strong overall accuracy at ${summary.overall_accuracy}% across ${summary.total_questions} recorded questions.`, bg:'var(--lavender)', tc:'var(--primary)' }
      : { icon:AlertTriangle, text:`Overall accuracy is ${summary?.overall_accuracy||0}% — shorter adaptive quizzes can help build steady momentum.`, bg:'var(--info-tint)', tc:'var(--info-deep, #2E6FA8)' },
    summary?.weak_topics?.length>0
      ? { icon:Target, text:`Focus recommended on ${summary.weak_topics.join(', ')}. Revisiting saved study notes before quizzing can raise retention.`, bg:'var(--info-tint)', tc:'var(--info-deep, #2E6FA8)' }
      : { icon:Trophy, text:'Balanced performance across practiced topics — no weak spots flagged right now.', bg:'var(--lavender)', tc:'var(--primary)' },
    topSubjects.length>0
      ? { icon:Flame, text:`Most practiced subject: ${topSubjects[0]?.topic} (${topSubjects[0]?.attempts} questions at ${Math.round(topSubjects[0]?.mastery || 0)}% mastery).`, bg:'var(--lavender)', tc:'var(--primary)' }
      : { icon:Lightbulb, text:'Complete a quiz in any subject to unlock personalized subject insights.', bg:'var(--info-tint)', tc:'var(--info-deep, #2E6FA8)' },
    { icon:Brain, text:`Estimated retention score: ${summary?.retention_score||100}% — spaced repetition scheduling is active.`, bg:'var(--info-tint)', tc:'var(--info-deep, #2E6FA8)' },
  ]

  const MonthNav = () => (
    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
      <button onClick={prevMonth} aria-label="Previous month" style={{ border:'1px solid var(--border)', background:'var(--bg)', cursor:'pointer', color:'var(--text-muted)', width:30, height:30, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center' }}>
        <ChevronLeft size={15}/>
      </button>
      <div style={{ fontSize:'0.85rem', fontWeight:700, minWidth:124, textAlign:'center' }}>{monthNames[viewMonth.month]} {viewMonth.year}</div>
      <button onClick={nextMonth} aria-label="Next month" style={{ border:'1px solid var(--border)', background:'var(--bg)', cursor:'pointer', color:'var(--text-muted)', width:30, height:30, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center' }}>
        <ChevronRight size={15}/>
      </button>
    </div>
  )

  const MonthHeatmap = () => {
    const { year, month } = viewMonth
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const days = Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1
      const iso = `${year}-${String(month + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`
      const count = heatmap[iso] || 0
      return { day, iso, count }
    })

    const maxMonth = Math.max(...days.map(d => d.count), 1)
    const monthColor = v => {
      if (!v) return 'var(--surface-alt)'
      const i = Math.min(Math.floor((v / maxMonth) * 5), 4)
      return ['var(--heat-0)','var(--heat-1)','var(--heat-2)','var(--heat-3)','var(--heat-4)'][i]
    }

    return (
      <div style={{ display:'grid', gridTemplateColumns:'repeat(7, 1fr)', gap:6 }}>
        {days.map(d => (
          <div key={d.iso} title={`${d.iso}: ${d.count} questions`}
            style={{ width:'100%', minHeight:30, display:'flex', alignItems:'center', justifyContent:'center', borderRadius:8, background:monthColor(d.count), fontSize:12 }}>
            <span style={{ color: d.count > maxMonth * 0.5 ? '#fff' : 'var(--text)', fontWeight:600 }}>{d.day}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}>
      <PageHeader icon={BarChart3} title="Learning Analytics"
        subtitle="Mastery, consistency, and quiz accuracy calculated from your recorded study sessions."
        illustration={<GrowthArt width={128} height={88} className="hidden-sm"/>}/>

      {/* Top Analytics Summary */}
      <div className="grid-4" style={{ marginBottom:'1.25rem' }}>
        <StatCard tinted icon={BrainCircuit} label="Overall Mastery" value={`${masteryAvg}%`} sub={practiced.length ? `Across ${practiced.length} practiced topics` : 'No mastery data yet'} tone="purple"/>
        <StatCard tinted icon={Flame} label="Learning Consistency" value={`${activeDays}d`} sub="Days with recorded activity" tone="warning"/>
        <StatCard tinted icon={Target} label="Quiz Accuracy" value={`${summary?.overall_accuracy||0}%`} sub={`${summary?.total_correct||0}/${summary?.total_questions||0} correct`} tone="success"/>
        <StatCard tinted icon={Trophy} label="Topics Completed" value={summary?.topics_mastered||0} sub="Topics at 75%+ mastery" tone="info"/>
      </div>

      {/* Learning Performance & Knowledge Tracing + Radar */}
      <div className="grid-2-wide" style={{ marginBottom:'1.25rem' }}>
        <Card>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:10, marginBottom:10 }}>
            <div>
              <h2 style={{ margin:0, fontSize:'1.02rem' }}>Knowledge Tracing &amp; Performance</h2>
              <p style={{ margin:'3px 0 0', fontSize:'0.78rem', color:'var(--text-muted)' }}>
                Recorded accuracy trend and question volume over time
              </p>
            </div>
            <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
              {practiced.length > 0 && (
                <select value={topicFilter} onChange={e => setTopicFilter(e.target.value)} aria-label="Filter by topic"
                  style={{ padding:'5px 10px', borderRadius:10, border:'1px solid var(--border)', background:'var(--bg)', color:'var(--text)', fontSize:'0.76rem', fontWeight:600 }}>
                  <option value="all">All subjects</option>
                  {practiced.map(m => <option key={m.topic} value={m.topic}>{m.topic}</option>)}
                </select>
              )}
              <div className="tab-bar" style={{ padding:3 }}>
                {[['7d','Weekly'],['14d','Monthly']].map(([k,lbl]) => (
                  <button key={k} onClick={() => setRange(k)} className={`tab-pill${range===k?' active':''}`} style={{ padding:'5px 11px', fontSize:'0.75rem' }}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredTraceData.some(d => d.questions > 0 || d.accuracy > 0) ? (
            <ResponsiveContainer width="100%" height={215}>
              <LineChart data={filteredTraceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/>
                <XAxis dataKey="day" tick={{ fontSize:11, fill:'var(--text-faint)' }}/>
                <YAxis yAxisId="l" domain={[0,100]} tick={{ fontSize:11, fill:'var(--text-faint)' }}/>
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize:11, fill:'var(--text-faint)' }}/>
                <Tooltip contentStyle={{ fontFamily:'Source Sans 3', fontSize:12, borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text)' }}/>
                <Legend wrapperStyle={{ fontSize:12 }}/>
                <Line yAxisId="l" connectNulls type="monotone" dataKey="accuracy" stroke="#5846B8" strokeWidth={2.6} dot={{ r:3.5, fill:'#5846B8' }} name="Accuracy %"/>
                <Line yAxisId="r" type="monotone" dataKey="questions" stroke="#18B6B5" strokeWidth={2.2} strokeDasharray="4 2" dot={{ r:2.5, fill:'#18B6B5' }} name="Questions"/>
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height:215, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column', gap:8 }}>
              <EmptyLearn width={120} height={90}/>
              <span style={{ color:'var(--text-muted)', fontSize:'0.83rem' }}>No recorded sessions for this filter yet.</span>
            </div>
          )}
        </Card>

        <Card>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.8rem' }}>
            <h2 style={{ margin:0, fontSize:'1.02rem' }}>Mastery Radar</h2>
            <Badge tone="teal">Mastery vs Retention</Badge>
          </div>
          {radarData.length > 0 ? (
            <ResponsiveContainer width="100%" height={215}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="var(--border)"/>
                <PolarAngleAxis dataKey="topic" tick={{ fontSize:10, fill:'var(--text-muted)' }}/>
                <Radar name="Mastery" dataKey="mastery" stroke="#5846B8" fill="#5846B8" fillOpacity={0.25}/>
                <Radar name="Retention" dataKey="retention" stroke="#18B6B5" fill="#18B6B5" fillOpacity={0.18}/>
                <Tooltip contentStyle={{ fontFamily:'Source Sans 3', fontSize:12, borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text)' }}/>
              </RadarChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height:215, display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-faint)', fontSize:'0.83rem', textAlign:'center' }}>
              Complete quizzes to visualize your mastery radar
            </div>
          )}
        </Card>
      </div>

      {/* Subject Mastery Horizontal Bars + Subject Activity */}
      <div className="grid-2-eq" style={{ marginBottom:'1.25rem' }}>
        <Card>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h2 style={{ margin:0, fontSize:'1.02rem' }}>Subject Mastery</h2>
            <span style={{ fontSize:'0.75rem', color:'var(--text-faint)' }}>Real recorded mastery</span>
          </div>
          {practiced.length === 0 ? (
            <div style={{ color:'var(--text-faint)', fontSize:'0.83rem', padding:'1.5rem 0', textAlign:'center' }}>No subject mastery recorded yet — start a quiz!</div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
              {practiced.slice(0, 6).map(m => {
                const pal = subjectPalette(m.topic)
                const score = Math.round(m.mastery_score || 0)
                return (
                  <div key={m.topic}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:5 }}>
                      <span style={{ fontSize:'0.84rem', fontWeight:650, color:'var(--text)' }}>{m.topic}</span>
                      <span style={{ fontSize:'0.76rem', fontWeight:700, color: pal.deep }}>{score}%</span>
                    </div>
                    <div style={{ height:8, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden' }}>
                      <div style={{ width:`${score}%`, height:'100%', background: pal.solidDeep, borderRadius:99, transition:'width 500ms ease' }}/>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <Card>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h2 style={{ margin:0, fontSize:'1.02rem' }}>Subject Performance</h2>
            <span style={{ fontSize:'0.75rem', color:'var(--text-faint)' }}>By question volume</span>
          </div>
          {topSubjects.length > 0 ? (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={topSubjects.map((s,i)=>({ name:s.topic.length>10?s.topic.slice(0,10)+'…':s.topic, mastery:Math.round(s.mastery), attempts:s.attempts, i }))} barSize={28}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/>
                <XAxis dataKey="name" tick={{ fontSize:10, fill:'var(--text-faint)' }}/>
                <YAxis domain={[0,100]} tick={{ fontSize:10, fill:'var(--text-faint)' }}/>
                <Tooltip contentStyle={{ fontFamily:'Source Sans 3', fontSize:12, borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text)' }}
                  formatter={(v,n,p)=>[`${v}% mastery · ${p.payload.attempts} questions`,'Subject']}/>
                <Bar dataKey="mastery" radius={[6,6,0,0]} name="Mastery %">
                  {topSubjects.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height:190, display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-faint)', fontSize:'0.83rem' }}>
              Complete quizzes to compare subject performance
            </div>
          )}
        </Card>
      </div>

      {/* XP Per Day + Retention */}
      <div className="grid-2-eq" style={{ marginBottom:'1.25rem' }}>
        <Card>
          <h2 style={{ margin:'0 0 1rem', fontSize:'1.02rem' }}>XP Earned Per Day</h2>
          <ResponsiveContainer width="100%" height={155}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/>
              <XAxis dataKey="day" tick={{ fontSize:10, fill:'var(--text-faint)' }}/>
              <YAxis tick={{ fontSize:10, fill:'var(--text-faint)' }}/>
              <Tooltip contentStyle={{ fontFamily:'Source Sans 3', fontSize:12, borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text)' }}/>
              <Bar dataKey="xp" fill="#5846B8" radius={[6,6,0,0]} name="XP"/>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <h2 style={{ margin:'0 0 1rem', fontSize:'1.02rem' }}>Retention by Subject</h2>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {practiced.slice(0,5).map((m,i)=>(
              <div key={m.topic}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                  <span style={{ fontSize:'0.8rem', color:'var(--text)', fontWeight:600 }}>{m.topic}</span>
                  <span style={{ fontSize:'0.74rem', fontWeight:700, color: m.retention_score>=70 ? 'var(--success-deep)' : 'var(--error)' }}>{Math.round(m.retention_score)}%</span>
                </div>
                <div style={{ height:6, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden' }}>
                  <div style={{ width:`${m.retention_score}%`, height:'100%', background:COLORS[i%COLORS.length], borderRadius:99 }}/>
                </div>
              </div>
            ))}
            {practiced.length === 0 && <div style={{ color:'var(--text-faint)', fontSize:'0.82rem' }}>No data yet — start quizzing!</div>}
          </div>
        </Card>
      </div>

      {/* Heatmap (Month view) */}
      <Card style={{ marginBottom:'1.25rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap', gap:10 }}>
          <div>
            <h2 style={{ margin:0, fontSize:'1.02rem' }}>Activity Heatmap</h2>
            <span style={{ fontSize:'0.75rem', color:'var(--text-muted)' }}>Daily recorded questions</span>
          </div>
          <MonthNav />
        </div>
        <MonthHeatmap />
        <div style={{ display:'flex', gap:5, alignItems:'center', marginTop:10, fontSize:'0.7rem', color:'var(--text-faint)' }}>
          <span>Less</span>
          {['var(--heat-0)','var(--heat-1)','var(--heat-2)','var(--heat-3)','var(--heat-4)'].map(c=><div key={c} style={{ width:12, height:12, borderRadius:3, background:c }}/>)}
          <span>More</span>
        </div>
      </Card>

      {/* AI Insights Panel */}
      <Card>
        <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:'1rem' }}>
          <AiSpark width={44} height={44}/>
          <div>
            <h2 style={{ margin:0, fontSize:'1.02rem' }}>Learning Recommendations</h2>
            <div style={{ fontSize:'0.76rem', color:'var(--text-muted)' }}>AI-guided insights from your real session history</div>
          </div>
        </div>
        <div className="grid-2-eq">
          {insights.map((ins,i)=>(
            <div key={i} style={{ padding:'13px 15px', borderRadius:16, background:ins.bg, display:'flex', gap:10, alignItems:'flex-start' }}>
              <div style={{ width:32, height:32, borderRadius:10, background:'var(--surface)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                <ins.icon size={16} color={ins.tc}/>
              </div>
              <div style={{ fontSize:'0.83rem', color:'var(--text-soft)', lineHeight:1.55 }}>{ins.text}</div>
            </div>
          ))}
        </div>
      </Card>
    </motion.div>
  )
}
