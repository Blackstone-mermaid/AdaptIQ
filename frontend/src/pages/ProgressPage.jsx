import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { analyticsAPI } from '../services/api'
import { motion } from 'framer-motion'
import { PageHeader, Card, Badge, PageSkeleton } from '../components/ui'
import { AchievementArt } from '../components/illustrations'
import { Lock, Target, BookOpen, Trophy, Star, Sparkles, GraduationCap, Crown, Flame, Zap, Rainbow, Gem, Brain } from 'lucide-react'

const BADGES = [
  { id:'first_q',  icon:Target,        name:'First Steps',   desc:'Answer 1 question',       bg:'var(--lavender)',    fg:'var(--primary)',            condition:s=>s.total_questions>=1 },
  { id:'q50',      icon:BookOpen,      name:'50 Questions',  desc:'Answer 50 questions',     bg:'var(--info-tint)',   fg:'var(--info-deep,#2E6FA8)',  condition:s=>s.total_questions>=50 },
  { id:'q100',     icon:Trophy,        name:'Century',       desc:'100 questions answered',  bg:'var(--sun-tint)',    fg:'#A86A00',                   condition:s=>s.total_questions>=100 },
  { id:'acc70',    icon:Star,          name:'Accurate',      desc:'Reach 70% accuracy',      bg:'var(--cyan)',        fg:'var(--secondary-deep)',     condition:s=>s.overall_accuracy>=70 },
  { id:'acc85',    icon:Sparkles,      name:'Sharp Mind',    desc:'Reach 85% accuracy',      bg:'var(--pink-tint)',   fg:'var(--pink-deep,#A85A82)',  condition:s=>s.overall_accuracy>=85 },
  { id:'master1',  icon:GraduationCap, name:'Topic Master',  desc:'Master any topic (75%+)', bg:'var(--success-tint)',fg:'var(--success-deep)',       condition:s=>s.topics_mastered>=1 },
  { id:'master3',  icon:Crown,         name:'Multi-Master',  desc:'Master 3 topics',         bg:'var(--lavender)',    fg:'var(--primary)',            condition:s=>s.topics_mastered>=3 },
  { id:'streak3',  icon:Flame,         name:'On Fire',       desc:'3-day streak',            bg:'var(--warning-tint)',fg:'var(--warning)',            condition:(s,u)=>(u?.streak||0)>=3 },
  { id:'streak7',  icon:Zap,           name:'Week Warrior',  desc:'7-day streak',            bg:'var(--sun-tint)',    fg:'#A86A00',                   condition:(s,u)=>(u?.streak||0)>=7 },
  { id:'level5',   icon:Rainbow,       name:'Level 5',       desc:'Reach level 5',           bg:'var(--pink-tint)',   fg:'var(--pink-deep,#A85A82)',  condition:(s,u)=>(u?.level||1)>=5 },
  { id:'q250',     icon:Gem,           name:'Scholar',       desc:'250 questions answered',  bg:'var(--info-tint)',   fg:'var(--info-deep,#2E6FA8)',  condition:s=>s.total_questions>=250 },
  { id:'retention',icon:Brain,         name:'Memory Palace', desc:'Retention score 80%+',    bg:'var(--cyan)',        fg:'var(--secondary-deep)',     condition:s=>s.retention_score>=80 },
]

const LEVEL_TITLES = ['','Beginner','Explorer','Apprentice','Practitioner','Intermediate','Advanced','Expert','Master','Grandmaster','Legend']

export default function ProgressPage() {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [mastery, setMastery] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([analyticsAPI.getSummary(), analyticsAPI.getMastery()])
      .then(([s,m])=>{ setSummary(s.data); setMastery(m.data) })
      .finally(()=>setLoading(false))
  },[])

  if (loading) return <PageSkeleton cards={4}/>

  const level = user?.level || 1, xp = user?.xp || 0
  const xpForLevel = level * 500, xpStart = (level - 1) * 500
  const xpPct = Math.min(100, Math.max(0, ((xp - xpStart) / Math.max(1, xpForLevel - xpStart)) * 100))
  const levelTitle = LEVEL_TITLES[Math.min(level, 10)] || 'Legend'
  const nextTitle = LEVEL_TITLES[Math.min(level + 1, 10)] || 'Legend'

  const unlocked = BADGES.filter(b => b.condition(summary || {}, user))
  const locked = BADGES.filter(b => !b.condition(summary || {}, user))

  return (
    <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}>
      <PageHeader icon={Trophy} title="My Progress"
        subtitle="Achievements, XP milestones, and mastery across all your subjects."
        illustration={<AchievementArt width={116} height={92} className="hidden-sm"/>}/>

      {/* XP Level Banner */}
      <div className="soft-card" style={{
        background:'linear-gradient(125deg, #5846B8 0%, #39258C 100%)',
        padding:'1.8rem', color:'#FFFFFF', marginBottom:'1.25rem', position:'relative', overflow:'hidden', border:'none',
      }}>
        <div style={{ position:'absolute', top:-35, right:-35, width:170, height:170, borderRadius:'50%', background:'rgba(255,255,255,0.07)' }}/>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'1.2rem', flexWrap:'wrap', gap:12 }}>
          <div>
            <div style={{ fontSize:'0.72rem', fontWeight:700, opacity:0.75, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:4 }}>Current Level</div>
            <div style={{ fontSize:'2.15rem', fontWeight:800, lineHeight:1, fontFamily:"'Plus Jakarta Sans',sans-serif" }}>Level {level}</div>
            <div style={{ fontSize:'0.95rem', opacity:0.88, marginTop:4 }}>{levelTitle}</div>
          </div>
          <div style={{ textAlign:'right' }}>
            <div style={{ fontSize:'0.72rem', opacity:0.75, marginBottom:4 }}>Total XP</div>
            <div style={{ fontSize:'1.85rem', fontWeight:800, fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{xp.toLocaleString()}</div>
            <div style={{ fontSize:'0.76rem', opacity:0.8, marginTop:2 }}>{Math.max(0, xpForLevel - xp)} XP to {nextTitle}</div>
          </div>
        </div>
        <div style={{ height:10, background:'rgba(255,255,255,0.2)', borderRadius:99, overflow:'hidden' }}>
          <motion.div initial={{ width:0 }} animate={{ width:`${xpPct}%` }} transition={{ duration:0.9, ease:'easeOut' }}
            style={{ height:'100%', background:'linear-gradient(90deg, #FFD66B, #FFF8E1)', borderRadius:99 }}/>
        </div>
        <div style={{ fontSize:'0.74rem', opacity:0.78, marginTop:6 }}>{Math.max(0, xp - xpStart)}/{xpForLevel - xpStart} XP toward Level {level + 1}</div>
        <div className="grid-4" style={{ marginTop:'1.15rem', paddingTop:'1.1rem', borderTop:'1px solid rgba(255,255,255,0.16)' }}>
          {[[Flame,`${user?.streak||0}d`,'Streak'],[Target,`${summary?.overall_accuracy||0}%`,'Accuracy'],[BookOpen,summary?.total_questions||0,'Questions'],[Trophy,summary?.topics_mastered||0,'Mastered']].map(([I,v,l])=>(
            <div key={l} style={{ textAlign:'center' }}>
              <div style={{ display:'flex', justifyContent:'center' }}><I size={17} color="#FFD66B"/></div>
              <div style={{ fontSize:'1.05rem', fontWeight:800, marginTop:3 }}>{v}</div>
              <div style={{ fontSize:'0.68rem', opacity:0.78 }}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Achievements */}
      <Card style={{ marginBottom:'1.25rem' }}>
        <div style={{ fontSize:'1rem', fontWeight:700, color:'var(--text)', marginBottom:'1rem', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          Achievements
          <Badge tone="lavender">{unlocked.length}/{BADGES.length} unlocked</Badge>
        </div>
        {unlocked.length === 0 ? (
          <p style={{ color:'var(--text-muted)', fontSize:'0.84rem', margin:'0 0 1rem' }}>Answer questions to unlock your first achievement badge!</p>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))', gap:10, marginBottom: locked.length ? '1.25rem' : 0 }}>
            {unlocked.map((b,i)=>(
              <motion.div key={b.id} initial={{ opacity:0, scale:0.9 }} animate={{ opacity:1, scale:1 }} transition={{ delay:i*0.03 }}
                className="lift-card"
                style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:6, padding:'14px 10px', background:b.bg, borderRadius:16, border:'1px solid var(--border)', textAlign:'center' }}>
                <div style={{ width:42, height:42, borderRadius:14, background:'var(--surface)', display:'flex', alignItems:'center', justifyContent:'center', color:b.fg }}>
                  <b.icon size={22} strokeWidth={1.9}/>
                </div>
                <div style={{ fontSize:'0.78rem', fontWeight:700, color:'var(--text)' }}>{b.name}</div>
                <div style={{ fontSize:'0.68rem', color:'var(--text-muted)', lineHeight:1.35 }}>{b.desc}</div>
              </motion.div>
            ))}
          </div>
        )}
        {locked.length > 0 && (
          <>
            <div style={{ fontSize:'0.75rem', fontWeight:700, color:'var(--text-faint)', marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
              <Lock size={12}/> Locked ({locked.length})
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))', gap:10 }}>
              {locked.slice(0,8).map(b=>(
                <div key={b.id} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5, padding:'12px 10px', background:'var(--bg)', borderRadius:14, border:'1px solid var(--border)', textAlign:'center', opacity:0.55 }}>
                  <div style={{ color:'var(--text-faint)' }}><b.icon size={22} strokeWidth={1.75}/></div>
                  <div style={{ fontSize:'0.74rem', fontWeight:650, color:'var(--text-muted)' }}>{b.name}</div>
                  <div style={{ fontSize:'0.64rem', color:'var(--text-faint)', lineHeight:1.3 }}>{b.desc}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* Subject Mastery */}
      <Card>
        <div style={{ fontSize:'1.02rem', fontWeight:700, color:'var(--text)', marginBottom:'1rem', fontFamily:"'Plus Jakarta Sans',sans-serif" }}>Subject Mastery</div>
        {mastery.filter(m=>m.attempts>0).length === 0 ? (
          <p style={{ color:'var(--text-faint)', fontSize:'0.83rem', margin:0 }}>Complete quizzes to see your mastery levels here!</p>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            {mastery.filter(m=>m.attempts>0).map(m=>(
              <div key={m.topic}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6, gap:8, flexWrap:'wrap' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ fontSize:'0.88rem', fontWeight:650, color:'var(--text)' }}>{m.topic}</span>
                    {m.mastery_score>=75 && <Badge tone="success">Mastered</Badge>}
                    {m.mastery_score<40 && <Badge tone="error">Needs work</Badge>}
                  </div>
                  <div style={{ display:'flex', gap:10, fontSize:'0.75rem', color:'var(--text-muted)' }}>
                    <span>{m.attempts} questions</span>
                    <span style={{ fontWeight:700, color:m.mastery_score>=75?'var(--success-deep)':m.mastery_score>=50?'var(--primary)':'var(--error)' }}>{Math.round(m.mastery_score)}%</span>
                  </div>
                </div>
                <div style={{ height:8, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden' }}>
                  <motion.div initial={{ width:0 }} animate={{ width:`${m.mastery_score}%` }} transition={{ duration:0.8, ease:'easeOut' }}
                    style={{ height:'100%', background:m.mastery_score>=75?'var(--success)':m.mastery_score>=50?'var(--primary)':'var(--warning)', borderRadius:99 }}/>
                </div>
                <div style={{ display:'flex', gap:14, marginTop:4, fontSize:'0.72rem', color:'var(--text-faint)' }}>
                  <span>Accuracy: {Math.round(m.accuracy)}%</span>
                  <span>Retention: {Math.round(m.retention_score)}%</span>
                  {m.streak>0 && <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><Flame size={11}/> {m.streak} streak</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </motion.div>
  )
}
