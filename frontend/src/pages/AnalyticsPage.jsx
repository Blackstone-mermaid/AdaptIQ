import { useState, useEffect } from 'react'
import { analyticsAPI } from '../services/api'
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, RadarChart, PolarGrid, PolarAngleAxis, Radar } from 'recharts'
import { motion } from 'framer-motion'

const card = { background:'#fff', borderRadius:16, padding:'1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const COLORS = ['#7F77DD','#1D9E75','#D4537E','#EF9F27','#534AB7','#0EA5E9','#8B5CF6','#14B8A6','#F59E0B','#EC4899']

export default function AnalyticsPage() {
  const [summary, setSummary] = useState(null)
  const [mastery, setMastery] = useState([])
  const [heatmap, setHeatmap] = useState({})
  const [loading, setLoading] = useState(true)

  // Month heatmap state and helpers (must be declared before any early returns)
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

  if (loading) return <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}><div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/></div>

  const chartData = summary?.daily_stats?.map(d=>({day:d.date.slice(5),accuracy:d.accuracy,questions:d.questions_attempted,xp:d.xp_earned})) || []
  const topSubjects = (summary?.top_subjects||[]).slice(0,8)
  const heatEntries = Object.entries(heatmap)
  const maxH = Math.max(...heatEntries.map(([,v])=>v),1)
  const hmColor = v => { if(!v) return '#F0EFFE'; const i=Math.min(Math.floor((v/maxH)*5),4); return ['#CECBF6','#AFA9EC','#7F77DD','#534AB7','#3C3489'][i] }

  // Radar data from top subjects
  const radarData = mastery.filter(m=>m.attempts>0).slice(0,7).map(m=>({
    topic: m.topic.length>8?m.topic.slice(0,8)+'…':m.topic,
    mastery: Math.round(m.mastery_score),
    retention: Math.round(m.retention_score)
  }))

  const insights = [
    (summary?.overall_accuracy>=70)
      ? {icon:'📈',text:`Strong accuracy at ${summary.overall_accuracy}%`,color:'#E1F5EE',tc:'#0F6E56'}
      : {icon:'⚠️',text:`Accuracy at ${summary?.overall_accuracy||0}% — keep practising`,color:'#FAEEDA',tc:'#854F0B'},
    summary?.weak_topics?.length>0
      ? {icon:'🎯',text:`Focus needed: ${summary.weak_topics.join(', ')}`,color:'#FBEAF0',tc:'#993556'}
      : {icon:'🏆',text:'No weak topics — great balance!',color:'#E1F5EE',tc:'#0F6E56'},
    topSubjects.length>0
      ? {icon:'🔥',text:`Most active: ${topSubjects[0]?.topic} (${topSubjects[0]?.attempts} questions)`,color:'#EEEDFE',tc:'#534AB7'}
      : {icon:'💡',text:'Start quizzing to see your top subjects',color:'#FEF3E0',tc:'#854F0B'},
    {icon:'🧠',text:`Retention score: ${summary?.retention_score||100}% — spaced repetition active`,color:'#E1F5EE',tc:'#0F6E56'},
  ]

  

  const MonthNav = () => (
    <div style={{display:'flex',alignItems:'center',gap:8}}>
      <button onClick={prevMonth} style={{border:'none',background:'none',cursor:'pointer',color:'#9D97C8'}}>&lt;</button>
      <div style={{fontSize:'0.86rem',fontWeight:600}}>{monthNames[viewMonth.month]} {viewMonth.year}</div>
      <button onClick={nextMonth} style={{border:'none',background:'none',cursor:'pointer',color:'#9D97C8'}}>&gt;</button>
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
    const monthColor = v => { if (!v) return '#F0EFFE'; const i = Math.min(Math.floor((v / maxMonth) * 5), 4); return ['#CECBF6','#AFA9EC','#7F77DD','#534AB7','#3C3489'][i] }

    return (
      <div style={{display:'grid',gridTemplateColumns:`repeat(7, 1fr)`,gap:6}}>
        {days.map(d => (
          <div key={d.iso} title={`${d.iso}: ${d.count} questions`} style={{width:'100%',minHeight:28,display:'flex',alignItems:'center',justifyContent:'center',borderRadius:6,background:monthColor(d.count),fontSize:12,color:'#fff'}}>
            <div style={{color:'#1a1440',fontWeight:600}}>{d.day}</div>
          </div>
        ))}
      </div>
    )
  }


  return (
    <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
      <div style={{marginBottom:'1.5rem'}}>
        <h1 style={{fontSize:'1.55rem',fontWeight:700,color:'#1a1440'}}>Learning Analytics</h1>
        <p style={{color:'#6B63A3',fontSize:'0.88rem',marginTop:4}}>Deep insights into your performance — all subjects tracked automatically</p>
      </div>

      {/* Stats row */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:'1.5rem'}}>
        {[{label:'Questions',val:summary?.total_questions||0,c:'#7F77DD'},{label:'Accuracy',val:`${summary?.overall_accuracy||0}%`,c:'#1D9E75'},{label:'Avg Speed',val:`${summary?.avg_response_time||0}s`,c:'#EF9F27'},{label:'Retention',val:`${summary?.retention_score||100}%`,c:'#534AB7'}].map(k=>(
          <div key={k.label} style={card}>
            <div style={{fontSize:'0.7rem',fontWeight:500,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.04em',marginBottom:5}}>{k.label}</div>
            <div style={{fontSize:'1.6rem',fontWeight:700,color:k.c}}>{k.val}</div>
          </div>
        ))}
      </div>

      <div style={{display:'grid',gridTemplateColumns:'2fr 1fr',gap:14,marginBottom:'1.5rem'}}>
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,marginBottom:'1rem',color:'#1a1440',display:'flex',justifyContent:'space-between'}}>Accuracy Over Time<span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>14 days</span></div>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEEDFE"/>
              <XAxis dataKey="day" tick={{fontSize:10,fill:'#9D97C8'}}/>
              <YAxis yAxisId="l" domain={[0,100]} tick={{fontSize:10,fill:'#9D97C8'}}/>
              <YAxis yAxisId="r" orientation="right" tick={{fontSize:10,fill:'#9D97C8'}}/>
              <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8}}/>
              <Line yAxisId="l" type="monotone" dataKey="accuracy" stroke="#7F77DD" strokeWidth={2.5} dot={{r:3}} name="Accuracy %"/>
              <Line yAxisId="r" type="monotone" dataKey="questions" stroke="#1D9E75" strokeWidth={2} strokeDasharray="4 2" dot={{r:2}} name="Questions"/>
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,marginBottom:'1rem',color:'#1a1440'}}>Mastery Radar</div>
          {radarData.length>0?(
            <ResponsiveContainer width="100%" height={180}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#EEEDFE"/>
                <PolarAngleAxis dataKey="topic" tick={{fontSize:9,fill:'#9D97C8'}}/>
                <Radar name="Mastery" dataKey="mastery" stroke="#7F77DD" fill="#7F77DD" fillOpacity={0.25}/>
                <Radar name="Retention" dataKey="retention" stroke="#1D9E75" fill="#1D9E75" fillOpacity={0.15}/>
                <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8}}/>
              </RadarChart>
            </ResponsiveContainer>
          ):(
            <div style={{height:180,display:'flex',alignItems:'center',justifyContent:'center',color:'#9D97C8',fontSize:'0.8rem'}}>Complete quizzes to see radar</div>
          )}
        </div>
      </div>

      {/* Top subjects bar chart - fully dynamic */}
      {topSubjects.length>0 && (
        <div style={{...card,marginBottom:'1.5rem'}}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            Top Subjects by Activity <span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>Auto-tracked from your quizzes</span>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={topSubjects.map((s,i)=>({name:s.topic.length>10?s.topic.slice(0,10)+'…':s.topic,mastery:Math.round(s.mastery),attempts:s.attempts,i}))} barSize={32}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEEDFE"/>
              <XAxis dataKey="name" tick={{fontSize:10,fill:'#9D97C8'}}/>
              <YAxis domain={[0,100]} tick={{fontSize:10,fill:'#9D97C8'}}/>
              <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8}}
                formatter={(v,n,p)=>[`${v}% mastery · ${p.payload.attempts} questions`,'Subject']}/>
              <Bar dataKey="mastery" radius={[4,4,0,0]} name="Mastery %">
                {topSubjects.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14,marginBottom:'1.5rem'}}>
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>XP Per Day</div>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEEDFE"/>
              <XAxis dataKey="day" tick={{fontSize:10,fill:'#9D97C8'}}/>
              <YAxis tick={{fontSize:10,fill:'#9D97C8'}}/>
              <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8}}/>
              <Bar dataKey="xp" fill="#7F77DD" radius={[4,4,0,0]} name="XP"/>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>Retention by Subject</div>
          <div style={{display:'flex',flexDirection:'column',gap:9}}>
            {mastery.filter(m=>m.attempts>0).slice(0,5).map((m,i)=>(
              <div key={m.topic}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:3}}>
                  <span style={{fontSize:'0.75rem',color:'#1a1440',maxWidth:100,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.topic}</span>
                  <span style={{fontSize:'0.7rem',fontWeight:600,color:m.retention_score>=70?'#1D9E75':'#D4537E'}}>{Math.round(m.retention_score)}%</span>
                </div>
                <div style={{height:5,background:'#EEEDFE',borderRadius:3,overflow:'hidden'}}>
                  <div style={{width:`${m.retention_score}%`,height:'100%',background:COLORS[i%COLORS.length],borderRadius:3}}/>
                </div>
              </div>
            ))}
            {mastery.filter(m=>m.attempts>0).length===0&&<div style={{color:'#9D97C8',fontSize:'0.8rem'}}>No data yet — start quizzing!</div>}
          </div>
        </div>
      </div>

      {/* Heatmap (Month view) */}
      <div style={{...card,marginBottom:'1.5rem'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1rem'}}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440'}}>Activity Heatmap <span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>Month view</span></div>
          <MonthNav />
        </div>
        <MonthHeatmap />
        <div style={{display:'flex',gap:5,alignItems:'center',marginTop:7,fontSize:'0.68rem',color:'#9D97C8'}}>
          <span>Less</span>
          {['#F0EFFE','#CECBF6','#AFA9EC','#7F77DD','#534AB7'].map(c=><div key={c} style={{width:11,height:11,borderRadius:2,background:c}}/>) }
          <span>More</span>
        </div>
      </div>

      {/* AI Insights */}
      <div style={card}>
        <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>AI Insights</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
          {insights.map((ins,i)=>(
            <div key={i} style={{padding:'12px 14px',borderRadius:10,background:ins.color}}>
              <div style={{fontSize:'1.1rem',marginBottom:4}}>{ins.icon}</div>
              <div style={{fontSize:'0.8rem',color:ins.tc,lineHeight:1.55}}>{ins.text}</div>
            </div>
          ))}
        </div>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </motion.div>
  )
}
