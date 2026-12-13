import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { analyticsAPI } from '../services/api'
import { motion } from 'framer-motion'
import { CheckCircle, Lock } from 'lucide-react'

const card = { background:'#fff', borderRadius:16, padding:'1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }

const BADGES = [
  { id:'first_q',  icon:'🎯', name:'First Steps',   desc:'Answer 1 question',       condition:s=>s.total_questions>=1 },
  { id:'q50',      icon:'📚', name:'50 Questions',   desc:'Answer 50 questions',     condition:s=>s.total_questions>=50 },
  { id:'q100',     icon:'🏆', name:'Century',        desc:'100 questions answered',  condition:s=>s.total_questions>=100 },
  { id:'acc70',    icon:'⭐', name:'Accurate',       desc:'Reach 70% accuracy',      condition:s=>s.overall_accuracy>=70 },
  { id:'acc85',    icon:'🌟', name:'Sharp Mind',     desc:'Reach 85% accuracy',      condition:s=>s.overall_accuracy>=85 },
  { id:'master1',  icon:'🎓', name:'Topic Master',   desc:'Master any topic (75%+)', condition:s=>s.topics_mastered>=1 },
  { id:'master3',  icon:'👑', name:'Multi-Master',   desc:'Master 3 topics',         condition:s=>s.topics_mastered>=3 },
  { id:'streak3',  icon:'🔥', name:'On Fire',        desc:'3-day streak',            condition:(s,u)=>(u?.streak||0)>=3 },
  { id:'streak7',  icon:'⚡', name:'Week Warrior',  desc:'7-day streak',            condition:(s,u)=>(u?.streak||0)>=7 },
  { id:'level5',   icon:'🌈', name:'Level 5',        desc:'Reach level 5',           condition:(s,u)=>(u?.level||1)>=5 },
  { id:'q250',     icon:'💎', name:'Scholar',        desc:'250 questions answered',  condition:s=>s.total_questions>=250 },
  { id:'retention',icon:'🧠', name:'Memory Palace',  desc:'Retention score 80%+',    condition:s=>s.retention_score>=80 },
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

  if(loading) return <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}><div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/></div>

  const level=user?.level||1, xp=user?.xp||0
  const xpForLevel=level*500, xpStart=(level-1)*500
  const xpPct=Math.min(((xp-xpStart)/(xpForLevel-xpStart))*100,100)
  const levelTitle=LEVEL_TITLES[Math.min(level,10)]||'Legend'
  const nextTitle=LEVEL_TITLES[Math.min(level+1,10)]||'Legend'

  const unlocked=BADGES.filter(b=>b.condition(summary||{},user))
  const locked=BADGES.filter(b=>!b.condition(summary||{},user))

  return (
    <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
      <div style={{marginBottom:'1.5rem'}}>
        <h1 style={{fontSize:'1.55rem',fontWeight:700,color:'#1a1440'}}>Your Progress</h1>
        <p style={{color:'#6B63A3',fontSize:'0.88rem',marginTop:4}}>Achievements, XP, and milestones across all your subjects</p>
      </div>

      {/* XP Level */}
      <div style={{background:'linear-gradient(135deg,#3C3489,#534AB7,#7F77DD)',borderRadius:20,padding:'1.8rem',color:'#fff',marginBottom:'1.5rem',position:'relative',overflow:'hidden'}}>
        <div style={{position:'absolute',top:-30,right:-30,width:150,height:150,borderRadius:'50%',background:'rgba(255,255,255,0.05)'}}/>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'1.2rem'}}>
          <div>
            <div style={{fontSize:'0.7rem',fontWeight:600,opacity:0.6,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:3}}>Level</div>
            <div style={{fontSize:'2.2rem',fontWeight:700,lineHeight:1}}>Level {level}</div>
            <div style={{fontSize:'0.95rem',opacity:0.82,marginTop:3}}>{levelTitle}</div>
          </div>
          <div style={{textAlign:'right'}}>
            <div style={{fontSize:'0.7rem',opacity:0.6,marginBottom:3}}>Total XP</div>
            <div style={{fontSize:'1.8rem',fontWeight:700}}>{xp.toLocaleString()}</div>
            <div style={{fontSize:'0.72rem',opacity:0.65,marginTop:2}}>{Math.max(0,xpForLevel-xp)} XP to {nextTitle}</div>
          </div>
        </div>
        <div style={{height:9,background:'rgba(255,255,255,0.2)',borderRadius:5,overflow:'hidden'}}>
          <motion.div initial={{width:0}} animate={{width:`${xpPct}%`}} transition={{duration:1,ease:'easeOut'}}
            style={{height:'100%',background:'linear-gradient(90deg,#AFA9EC,#fff)',borderRadius:5}}/>
        </div>
        <div style={{fontSize:'0.7rem',opacity:0.55,marginTop:5}}>{xp-xpStart}/{xpForLevel-xpStart} XP this level</div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10,marginTop:'1rem',paddingTop:'1rem',borderTop:'1px solid rgba(255,255,255,0.15)'}}>
          {[['🔥',`${user?.streak||0}d`,'Streak'],['🎯',`${summary?.overall_accuracy||0}%`,'Accuracy'],['📚',summary?.total_questions||0,'Questions'],['🏆',summary?.topics_mastered||0,'Mastered']].map(([i,v,l])=>(
            <div key={l} style={{textAlign:'center'}}>
              <div style={{fontSize:'1.1rem'}}>{i}</div>
              <div style={{fontSize:'1rem',fontWeight:700,marginTop:2}}>{v}</div>
              <div style={{fontSize:'0.62rem',opacity:0.6}}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Badges */}
      <div style={{...card,marginBottom:'1.5rem'}}>
        <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          Achievements <span style={{fontSize:'0.75rem',background:'#EEEDFE',color:'#534AB7',padding:'2px 10px',borderRadius:20,fontWeight:600}}>{unlocked.length}/{BADGES.length}</span>
        </div>
        {unlocked.length===0 ? <p style={{color:'#9D97C8',fontSize:'0.82rem'}}>Answer questions to unlock achievements!</p> : (
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(105px,1fr))',gap:9,marginBottom:unlocked.length&&locked.length?'1rem':0}}>
            {unlocked.map((b,i)=>(
              <motion.div key={b.id} initial={{opacity:0,scale:0.8}} animate={{opacity:1,scale:1}} transition={{delay:i*0.04}}
                style={{display:'flex',flexDirection:'column',alignItems:'center',gap:5,padding:'11px 8px',background:'linear-gradient(135deg,#EEEDFE,#F0EFFE)',borderRadius:12,border:'1px solid rgba(127,119,221,0.15)',textAlign:'center'}}>
                <div style={{fontSize:'1.7rem'}}>{b.icon}</div>
                <div style={{fontSize:'0.7rem',fontWeight:600,color:'#1a1440'}}>{b.name}</div>
                <div style={{fontSize:'0.62rem',color:'#9D97C8',lineHeight:1.3}}>{b.desc}</div>
              </motion.div>
            ))}
          </div>
        )}
        {locked.length>0 && (
          <>
            <div style={{fontSize:'0.75rem',fontWeight:600,color:'#9D97C8',marginBottom:8,display:'flex',alignItems:'center',gap:5}}><Lock size={11}/> Locked ({locked.length})</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(105px,1fr))',gap:9}}>
              {locked.slice(0,6).map(b=>(
                <div key={b.id} style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4,padding:'10px 8px',background:'#F5F4FE',borderRadius:12,border:'1px solid rgba(127,119,221,0.08)',textAlign:'center',opacity:0.5,filter:'grayscale(0.5)'}}>
                  <div style={{fontSize:'1.5rem'}}>{b.icon}</div>
                  <div style={{fontSize:'0.68rem',fontWeight:600,color:'#6B63A3'}}>{b.name}</div>
                  <div style={{fontSize:'0.6rem',color:'#9D97C8',lineHeight:1.3}}>{b.desc}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Subject Mastery - fully dynamic */}
      <div style={card}>
        <div style={{fontSize:'0.88rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem'}}>Subject Mastery</div>
        {mastery.filter(m=>m.attempts>0).length===0 ? (
          <p style={{color:'#9D97C8',fontSize:'0.82rem'}}>Complete quizzes to see your mastery levels here!</p>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:14}}>
            {mastery.filter(m=>m.attempts>0).map(m=>(
              <div key={m.topic}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:5}}>
                  <div style={{display:'flex',alignItems:'center',gap:7}}>
                    <span style={{fontSize:'0.85rem',fontWeight:500,color:'#1a1440'}}>{m.topic}</span>
                    {m.mastery_score>=75&&<span style={{fontSize:'0.62rem',background:'#E1F5EE',color:'#0F6E56',padding:'1px 7px',borderRadius:10,fontWeight:600}}>MASTERED</span>}
                    {m.mastery_score<40&&<span style={{fontSize:'0.62rem',background:'#FBEAF0',color:'#993556',padding:'1px 7px',borderRadius:10,fontWeight:600}}>NEEDS WORK</span>}
                  </div>
                  <div style={{display:'flex',gap:10,fontSize:'0.72rem',color:'#6B63A3'}}>
                    <span>{m.attempts} Q</span>
                    <span style={{fontWeight:600,color:m.mastery_score>=75?'#1D9E75':m.mastery_score>=50?'#534AB7':'#D4537E'}}>{Math.round(m.mastery_score)}%</span>
                  </div>
                </div>
                <div style={{height:7,background:'#EEEDFE',borderRadius:4,overflow:'hidden'}}>
                  <motion.div initial={{width:0}} animate={{width:`${m.mastery_score}%`}} transition={{duration:0.8,ease:'easeOut'}}
                    style={{height:'100%',background:m.mastery_score>=75?'linear-gradient(90deg,#1D9E75,#0F6E56)':m.mastery_score>=50?'linear-gradient(90deg,#7F77DD,#534AB7)':'linear-gradient(90deg,#EF9F27,#D4537E)',borderRadius:4}}/>
                </div>
                <div style={{display:'flex',gap:12,marginTop:3,fontSize:'0.68rem',color:'#9D97C8'}}>
                  <span>Accuracy: {Math.round(m.accuracy)}%</span>
                  <span>Retention: {Math.round(m.retention_score)}%</span>
                  {m.streak>0&&<span>🔥 {m.streak} streak</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </motion.div>
  )
}
