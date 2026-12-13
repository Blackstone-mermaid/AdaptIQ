import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { analyticsAPI, recommendationsAPI, quizAPI } from '../services/api'
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Target, Star, CheckCircle, AlertCircle, Zap, Clock, Brain, TrendingUp, Play, ChevronRight } from 'lucide-react'
import { motion } from 'framer-motion'

const card = { background:'#fff', borderRadius:16, padding:'1.2rem 1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }

const SUBJECT_COLORS = ['#7F77DD','#1D9E75','#D4537E','#EF9F27','#534AB7','#0EA5E9','#8B5CF6','#EC4899','#14B8A6','#F59E0B']

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [recs, setRecs] = useState([])
  const [rl, setRl] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([analyticsAPI.getSummary(), recommendationsAPI.getAll(), quizAPI.getRLState()])
      .then(([s, r, rl]) => { setSummary(s.data); setRecs(r.data); setRl(rl.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  if (loading) return (
    <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}>
      <div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>
    </div>
  )

  const focusSubjects = user?.focus_subjects || []
  const chartData = summary?.daily_stats?.slice(-7).map(d=>({day:d.date.slice(5),accuracy:d.accuracy,questions:d.questions_attempted,xp:d.xp_earned})) || []

  // Top subjects chart — only from user's actual activity
  const topSubjectsData = (summary?.top_subjects || []).slice(0, 6).map((s, i) => ({
    name: s.topic.length > 10 ? s.topic.slice(0, 10) + '…' : s.topic,
    fullName: s.topic,
    mastery: Math.round(s.mastery),
    accuracy: Math.round(s.accuracy),
    attempts: s.attempts,
    fill: SUBJECT_COLORS[i % SUBJECT_COLORS.length]
  }))

  // Focus subjects with their mastery (from summary)
  const focusSubjectStats = focusSubjects.map(subj => {
    const found = (summary?.top_subjects || []).find(s => s.topic === subj)
    return { name: subj, mastery: found?.mastery || 0, attempts: found?.attempts || 0, accuracy: found?.accuracy || 0 }
  })

  const kpis = [
    { label:'Accuracy',    value:`${summary?.overall_accuracy||0}%`,  icon:Target,     color:'#7F77DD', bg:'#EEEDFE', sub:`${summary?.total_correct||0}/${summary?.total_questions||0} correct` },
    { label:'Skill Level', value:`Lv ${summary?.level||1}`,           icon:Star,       color:'#1D9E75', bg:'#E1F5EE', sub:`${summary?.xp||0} XP earned` },
    { label:'Mastered',    value:summary?.topics_mastered||0,         icon:CheckCircle,color:'#534AB7', bg:'#EEEDFE', sub:'Topics at 75%+' },
    { label:'Questions',   value:summary?.total_questions||0,         icon:Brain,      color:'#EF9F27', bg:'#FEF3E0', sub:'Total answered' },
    { label:'Retention',   value:`${summary?.retention_score||100}%`, icon:TrendingUp, color:'#1D9E75', bg:'#E1F5EE', sub:'Memory strength' },
    { label:'Avg Speed',   value:`${summary?.avg_response_time||0}s`, icon:Clock,      color:'#6B63A3', bg:'#F0EFFE', sub:'Per question' },
    { label:'Streak',      value:`${user?.streak||0}d`,               icon:Zap,        color:'#EF9F27', bg:'#FEF3E0', sub:'Daily learning' },
    { label:'Weak Topics', value:summary?.weak_topics?.length||0,     icon:AlertCircle,color:'#D4537E', bg:'#FBEAF0', sub:summary?.weak_topics?.slice(0,2).join(', ')||'None' },
  ]

  return (
    <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
      {/* Header */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'1.5rem'}}>
        <div>
          <h1 style={{fontSize:'1.55rem',fontWeight:700,color:'#1a1440'}}>Welcome back, {user?.username} 👋</h1>
          <p style={{color:'#6B63A3',fontSize:'0.88rem',marginTop:4}}>
            {focusSubjects.length > 0
              ? `Focused on: ${focusSubjects.slice(0,3).join(' · ')}${focusSubjects.length>3?` +${focusSubjects.length-3} more`:''}`
              : 'Ready to learn something new today?'}
          </p>
        </div>
        <button onClick={()=>navigate('/quiz')} style={{display:'flex',alignItems:'center',gap:8,padding:'10px 20px',background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,fontWeight:600,fontSize:'0.88rem',cursor:'pointer',fontFamily:'Sora,sans-serif',whiteSpace:'nowrap'}}>
          <Play size={15}/> Start Quiz
        </button>
      </div>

      {/* RL Engine Panel */}
      {rl && (
        <div style={{background:'linear-gradient(135deg,#3C3489,#534AB7)',borderRadius:16,padding:'1.1rem 1.3rem',color:'#fff',marginBottom:'1.5rem'}}>
          <div style={{fontSize:'0.7rem',fontWeight:600,opacity:0.6,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:4}}>⚡ Adaptive AI Engine — Q-Learning</div>
          <div style={{fontSize:'0.9rem',fontWeight:600,marginBottom:3}}>→ {rl.last_action?.replace(/_/g,' ')||'Ready to adapt to your performance'}</div>
          <div style={{fontSize:'0.75rem',opacity:0.7}}>Accuracy window: {Math.round((rl.accuracy_window||0.5)*100)}% · {rl.consecutive_correct} correct streak · {rl.consecutive_wrong} wrong streak</div>
          {rl.memory && (
            <div style={{fontSize:'0.72rem',opacity:0.65,marginTop:4}}>
              🧠 Memory — session {rl.memory.session?.questions||0}Q{rl.memory.session?.accuracy!=null?` · ${Math.round(rl.memory.session.accuracy*100)}% acc`:''} · {rl.memory.session?.state||'engaged'}
              {' · '}learning rate {Math.round((rl.memory.longterm?.learning_rate||0)*100)}%
              {rl.memory.longterm?.hint_rate>0?` · hint use ${Math.round(rl.memory.longterm.hint_rate*100)}%`:''}
              {rl.memory.longterm?.review_accuracy!=null?` · recall ${Math.round(rl.memory.longterm.review_accuracy*100)}%`:''}
              {rl.memory.weak_topics?.length>0?` · weak: ${rl.memory.weak_topics.slice(0,2).join(', ')}`:''}
            </div>
          )}
          <div style={{display:'flex',gap:18,marginTop:'0.7rem'}}>
            {[['α 0.1','Learn Rate'],['γ 0.9','Discount'],[(rl.last_reward>0?'+':'')+rl.last_reward,'Last Reward'],[rl.total_reward?.toFixed(1)||'0','Total Reward']].map(([v,l])=>(
              <div key={l} style={{textAlign:'center'}}><div style={{fontSize:'0.95rem',fontWeight:700}}>{v}</div><div style={{fontSize:'0.62rem',opacity:0.55,marginTop:1}}>{l}</div></div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:'1.5rem'}}>
        {kpis.map((k,i)=>(
          <motion.div key={k.label} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{delay:i*0.04}} style={card}>
            <div style={{display:'flex',alignItems:'center',gap:7,marginBottom:8}}>
              <div style={{width:26,height:26,borderRadius:7,background:k.bg,display:'flex',alignItems:'center',justifyContent:'center'}}>
                <k.icon size={13} color={k.color}/>
              </div>
              <span style={{fontSize:'0.7rem',fontWeight:500,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.04em'}}>{k.label}</span>
            </div>
            <div style={{fontSize:'1.5rem',fontWeight:700,color:'#1a1440',lineHeight:1}}>{k.value}</div>
            <div style={{fontSize:'0.68rem',color:'#9D97C8',marginTop:4,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{k.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Charts Row */}
      <div style={{display:'grid',gridTemplateColumns:'2fr 1fr',gap:14,marginBottom:'1.5rem'}}>
        {/* Accuracy Trend */}
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            Accuracy Trend <span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>Last 7 days</span>
          </div>
          {chartData.some(d=>d.accuracy>0) ? (
            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEEDFE"/>
                <XAxis dataKey="day" tick={{fontSize:10,fill:'#9D97C8'}}/>
                <YAxis domain={[0,100]} tick={{fontSize:10,fill:'#9D97C8'}}/>
                <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8,border:'1px solid #EEEDFE'}}/>
                <Line type="monotone" dataKey="accuracy" stroke="#7F77DD" strokeWidth={2.5} dot={{fill:'#7F77DD',r:3}} name="Accuracy %"/>
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div style={{height:150,display:'flex',alignItems:'center',justifyContent:'center',color:'#9D97C8',fontSize:'0.82rem'}}>
              Complete quizzes to see your accuracy trend
            </div>
          )}
        </div>

        {/* Focus Subject Progress */}
        <div style={card}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>Your Subjects</div>
          {focusSubjectStats.length > 0 ? (
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              {focusSubjectStats.slice(0,5).map((s,i)=>(
                <div key={s.name}>
                  <div style={{display:'flex',justifyContent:'space-between',marginBottom:3}}>
                    <span style={{fontSize:'0.78rem',fontWeight:500,color:'#1a1440',maxWidth:100,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.name}</span>
                    <span style={{fontSize:'0.72rem',fontWeight:600,color:SUBJECT_COLORS[i%SUBJECT_COLORS.length]}}>{s.attempts>0?`${Math.round(s.mastery)}%`:'New'}</span>
                  </div>
                  <div style={{height:5,background:'#EEEDFE',borderRadius:3,overflow:'hidden'}}>
                    <div style={{width:`${s.mastery}%`,height:'100%',background:SUBJECT_COLORS[i%SUBJECT_COLORS.length],borderRadius:3,transition:'width 0.8s ease'}}/>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{color:'#9D97C8',fontSize:'0.8rem'}}>Add subjects in Profile to track here</div>
          )}
        </div>
      </div>

      {/* Top Subjects Activity Bar Chart */}
      {topSubjectsData.length > 0 && (
        <div style={{...card,marginBottom:'1.5rem'}}>
          <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            Subject Activity <span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>Questions answered per subject</span>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={topSubjectsData} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEEDFE"/>
              <XAxis dataKey="name" tick={{fontSize:10,fill:'#9D97C8'}}/>
              <YAxis tick={{fontSize:10,fill:'#9D97C8'}}/>
              <Tooltip contentStyle={{fontFamily:'Sora',fontSize:11,borderRadius:8}}
                formatter={(val,name,props)=>[`${props.payload.attempts} questions, ${props.payload.mastery}% mastery`,props.payload.fullName]}/>
              <Bar dataKey="mastery" fill="#7F77DD" radius={[4,4,0,0]} name="Mastery %">
                {topSubjectsData.map((entry,i)=>(
                  <rect key={i} fill={entry.fill}/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Recommendations */}
      <div style={card}>
        <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          AI Recommendations <span style={{fontSize:'0.72rem',color:'#9D97C8',fontWeight:400}}>Based on your performance</span>
        </div>
        {recs.length === 0 ? (
          <div style={{color:'#9D97C8',fontSize:'0.82rem',padding:'0.5rem 0'}}>
            Complete some quizzes to get personalized recommendations!
          </div>
        ) : (
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
            {recs.map((r,i)=>(
              <div key={i} onClick={()=>navigate('/quiz')} style={{display:'flex',alignItems:'flex-start',gap:8,padding:'10px 12px',borderRadius:10,border:'1px solid rgba(127,119,221,0.1)',background:'#F9F8FF',cursor:'pointer'}}>
                <div style={{width:7,height:7,borderRadius:'50%',background:r.type==='revise'?'#D4537E':r.type==='advance'?'#1D9E75':r.type==='review'?'#EF9F27':'#7F77DD',marginTop:5,flexShrink:0}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:'0.78rem',color:'#1a1440',lineHeight:1.5}}>{r.message}</div>
                  <div style={{fontSize:'0.68rem',color:'#9D97C8',marginTop:2}}>{r.reason}</div>
                </div>
                <ChevronRight size={13} style={{color:'#9D97C8',flexShrink:0,marginTop:3}}/>
              </div>
            ))}
          </div>
        )}
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </motion.div>
  )
}
