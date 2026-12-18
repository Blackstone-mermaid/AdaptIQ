import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { ThemeToggle, ProgressRing } from '../components/ui'
import Mascot from '../components/Mascot'
import {
  Brain, Zap, BarChart3, Target, Flame, BookOpen, Lightbulb, GraduationCap,
  Shield, Rocket, Star, Trophy, Sparkles, Check, Menu, X, ArrowRight,
  ChevronDown, Play, Moon, Sun, Twitter, Github, Linkedin, Mail,
} from 'lucide-react'

const wrap = { maxWidth: 1120, margin: '0 auto', padding: '0 1.5rem' }
const sectionGap = { padding: '4.5rem 0' }

const FEATURES = [
  { icon: Brain,       title: 'Adaptive difficulty',   text: 'Questions tune themselves to your mastery — never too easy, never brutal.' },
  { icon: Sparkles,    title: 'Smart recommendations', text: 'Your next best topic, suggested from real performance data.' },
  { icon: BarChart3,   title: 'Progress analytics',    text: 'Mastery, retention and heatmaps across subjects, topics and concepts.' },
  { icon: Target,      title: 'Mixed quizzes',         text: 'MCQs, case studies, coding and interview questions in one test.' },
  { icon: Flame,       title: 'Streaks & rewards',     text: 'XP, badges and streaks that celebrate consistency.' },
  { icon: Moon,        title: 'Light & dark mode',     text: 'Easy on the eyes, day or night.' },
  { icon: Rocket,      title: 'AI tutor',              text: 'Ask doubts, get hints, run mock interviews — grounded in your notes.' },
  { icon: Shield,      title: 'Private by design',     text: 'Your materials and progress stay yours.' },
]

const STEPS = [
  { n: 1, icon: Target,    title: 'Take a quick assessment', text: 'A short diagnostic shows where you stand.' },
  { n: 2, icon: Sparkles,  title: 'Get your path',           text: 'AdaptIQ maps a personalized route through your subjects.' },
  { n: 3, icon: BookOpen,  title: 'Learn at your pace',      text: 'AI notes, uploads and spaced revision — on your schedule.' },
  { n: 4, icon: Trophy,    title: 'Track & level up',       text: 'Watch mastery grow and streaks build.' },
]

const PATHS = [
  { title: 'Data Structures', level: 'Beginner → Advanced', time: '12 weeks', cat: 'CS Core', mastery: 68 },
  { title: 'Machine Learning', level: 'Intermediate',       time: '10 weeks', cat: 'AI',      mastery: 42 },
  { title: 'Operating Systems',level: 'Intermediate',       time: '8 weeks',  cat: 'CS Core', mastery: 81 },
]

const TESTIMONIALS = [
  { name: 'Aarav M.',  role: 'CS Undergrad', quote: 'The adaptive quizzes feel like they read my mind — hard when I\'m ready, gentle when I\'m not.' },
  { name: 'Priya S.',  role: 'GATE Aspirant', quote: 'Saved me 10 hours a week. The revision plan tells me exactly what to study and when.' },
  { name: 'Daniel K.', role: 'Career Switcher', quote: 'Finally an app that explains the "why", not just drills me on answers.' },
]

const PLANS = [
  { name: 'Free',    price: 0,  perks: ['3 study rooms', 'Daily quizzes', 'Basic analytics', 'Community support'] },
  { name: 'Pro',     price: 12, perks: ['Unlimited rooms', 'AI tutor & mock interviews', 'Full analytics & heatmaps', 'Priority AI notes'], hot: true },
  { name: 'Teams',   price: 29, perks: ['Everything in Pro', 'Class management', 'Shared study rooms', 'SSO & admin controls'] },
]

const FAQS = [
  ['Is AdaptIQ really adaptive?', 'Yes — every quiz answer updates your mastery model, which feeds back into question difficulty, revision timing and recommendations.'],
  ['What can I upload?', 'PDFs, DOCX, PPTX, TXT and Markdown files. Text is extracted and used to ground AI notes, tests and the tutor.'],
  ['Does it work on mobile?', 'Yes — the layout is responsive from 360px phones up to desktop, and the app is installable as a PWA.'],
  ['How does the AI tutor work?', 'It answers using your saved notes and uploaded materials via retrieval-augmented generation, plus your learning history.'],
  ['Is my data private?', 'Your uploads and progress are private to your account. We never sell learner data.'],
]

export default function LandingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const [yearly, setYearly] = useState(false)
  const [openFaq, setOpenFaq] = useState(0)

  const cta = () => user ? navigate('/dashboard') : navigate('/register')

  return (
    <div style={{ background:'var(--bg)', color:'var(--text)', minHeight:'100vh' }}>
      {/* ============ NAVBAR ============ */}
      <nav className="glass" style={{ position:'sticky', top:0, zIndex:50, borderBottom:'1px solid var(--border)', background:'color-mix(in srgb, var(--bg) 80%, transparent)' }}>
        <div style={{ ...wrap, display:'flex', alignItems:'center', justifyContent:'space-between', height:64 }}>
          <Link to="/" style={{ display:'flex', alignItems:'center', gap:10, textDecoration:'none' }}>
            <div style={{ width:34, height:34, borderRadius:10, background:'linear-gradient(135deg,var(--primary),var(--primary-deep))', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Brain size={18} color="var(--on-primary)"/>
            </div>
            <span style={{ fontWeight:800, fontSize:'1.15rem', color:'var(--text)', fontFamily:"'Plus Jakarta Sans',sans-serif" }}>AdaptIQ</span>
          </Link>
          <div className="hidden md:flex" style={{ gap:26, fontSize:'0.9rem', fontWeight:500 }}>
            {[['#features','Features'],['#how','How it works'],['#paths','Learning paths'],['#pricing','Pricing'],['#faq','FAQ']].map(([h,l]) => (
              <a key={h} href={h} style={{ color:'var(--text-muted)', textDecoration:'none' }}
                onMouseEnter={e=>e.target.style.color='var(--primary)'} onMouseLeave={e=>e.target.style.color='var(--text-muted)'}>{l}</a>
            ))}
          </div>
          <div className="hidden md:flex" style={{ alignItems:'center', gap:10 }}>
            <ThemeToggle/>
            {user
              ? <button onClick={()=>navigate('/dashboard')} style={btnPrimary}>Open app <ArrowRight size={15}/></button>
              : <>
                  <Link to="/login" style={{ color:'var(--text-muted)', textDecoration:'none', fontWeight:600, fontSize:'0.9rem' }}>Log in</Link>
                  <button onClick={()=>navigate('/register')} style={btnPrimary}>Get started <ArrowRight size={15}/></button>
                </>}
          </div>
          <button className="md:hidden" onClick={()=>setMenu(m=>!m)} aria-label="Menu"
            style={{ background:'none', border:'none', color:'var(--text)', cursor:'pointer', padding:8 }}>
            {menu ? <X size={22}/> : <Menu size={22}/>}
          </button>
        </div>
        {menu && (
          <div style={{ borderTop:'1px solid var(--border)', padding:'0.8rem 1.5rem', display:'flex', flexDirection:'column', gap:10 }}>
            {[['#features','Features'],['#how','How it works'],['#paths','Learning paths'],['#pricing','Pricing'],['#faq','FAQ']].map(([h,l]) => (
              <a key={h} href={h} onClick={()=>setMenu(false)} style={{ color:'var(--text)', textDecoration:'none', fontWeight:600, padding:'6px 0' }}>{l}</a>
            ))}
            <div style={{ display:'flex', gap:10, marginTop:6 }}>
              <ThemeToggle/>
              {user
                ? <button onClick={()=>navigate('/dashboard')} style={{...btnPrimary,flex:1,justifyContent:'center'}}>Open app</button>
                : <>
                    <Link to="/login" style={{ ...btnGhost, flex:1, textAlign:'center', textDecoration:'none' }}>Log in</Link>
                    <button onClick={()=>navigate('/register')} style={{...btnPrimary,flex:1,justifyContent:'center'}}>Get started</button>
                  </>}
            </div>
          </div>
        )}
      </nav>

      {/* ============ HERO ============ */}
      <section style={{ ...sectionGap, paddingTop:'4rem', paddingBottom:'3.5rem', position:'relative', overflow:'hidden' }}>
        <div style={{ position:'absolute', inset:0, pointerEvents:'none', opacity:0.5 }}>
          <div style={{ position:'absolute', top:-120, right:-80, width:420, height:420, borderRadius:'50%', background:'radial-gradient(circle, color-mix(in srgb, var(--primary) 14%, transparent), transparent 70%)' }}/>
          <div style={{ position:'absolute', bottom:-140, left:-100, width:380, height:380, borderRadius:'50%', background:'radial-gradient(circle, color-mix(in srgb, var(--secondary) 12%, transparent), transparent 70%)' }}/>
        </div>
        <div style={{ ...wrap, display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))', gap:40, alignItems:'center', position:'relative' }}>
          <div>
            <div style={{ display:'inline-flex', alignItems:'center', gap:8, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:999, padding:'6px 14px', fontSize:'0.8rem', fontWeight:600, color:'var(--text-muted)', marginBottom:20 }}>
              <Sparkles size={13} color="var(--accent)"/> AI-personalized learning paths
            </div>
            <h1 style={{ fontSize:'clamp(2.1rem,5vw,3.4rem)', lineHeight:1.12, margin:'0 0 18px', color:'var(--text)' }}>
              Learn your way.<br/><span style={{ color:'var(--primary)' }}>Learn smarter.</span>
            </h1>
            <p style={{ fontSize:'1.05rem', color:'var(--text-muted)', margin:'0 0 28px', maxWidth:'46ch' }}>
              AdaptIQ builds a personalized study path from your goals, uploads and quiz performance — then adapts every question to where you actually are.
            </p>
            <div style={{ display:'flex', gap:12, flexWrap:'wrap', marginBottom:22 }}>
              <button onClick={cta} style={btnPrimary}>Start learning free <ArrowRight size={16}/></button>
              <a href="#how" style={{ ...btnGhost, textDecoration:'none' }}><Play size={15}/> See how it works</a>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:12, fontSize:'0.85rem', color:'var(--text-muted)' }}>
              <div style={{ display:'flex' }}>
                {['A','P','D','S'].map((l,i)=>(
                  <div key={i} style={{ width:28, height:28, borderRadius:'50%', marginLeft:i?-8:0, border:'2px solid var(--bg)',
                    background:['var(--primary)','var(--secondary)','var(--accent)','var(--error)'][i], color:'var(--on-primary)',
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:'0.7rem', fontWeight:700 }}>{l}</div>
                ))}
              </div>
              Join <b style={{ color:'var(--text)' }}>10,000+</b> learners already adapting
            </div>
          </div>

          {/* floating dashboard preview */}
          <div style={{ position:'relative', display:'flex', justifyContent:'center' }}>
            <div className="float-card" style={{
              background:'var(--surface)', border:'1px solid var(--border)', borderRadius:24,
              boxShadow:'var(--shadow-lift)', padding:'1.6rem', width:'100%', maxWidth:420,
            }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
                <div>
                  <div style={{ fontSize:'0.72rem', color:'var(--text-faint)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.06em' }}>Today</div>
                  <div style={{ fontWeight:700, fontSize:'1rem', color:'var(--text)' }}>Operating Systems</div>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:5, background:'var(--warning-tint)', border:'1px solid var(--warning-soft)', borderRadius:999, padding:'4px 10px', fontSize:'0.75rem', fontWeight:700, color:'var(--warning)' }}>
                  <Flame size={12}/> 5-day streak
                </div>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:18, marginBottom:14 }}>
                <ProgressRing value={72} size={86} stroke={9} color="var(--primary)">
                  <span style={{ fontWeight:800, fontSize:'1.05rem', color:'var(--text)' }}>72%</span>
                </ProgressRing>
                <div style={{ flex:1, display:'flex', flexDirection:'column', gap:8 }}>
                  {[['Process Sync',82,'var(--chart-1)'],['Deadlocks',64,'var(--chart-2)'],['Memory Mgmt',45,'var(--chart-3)']].map(([t,v,c])=>(
                    <div key={t}>
                      <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.75rem', marginBottom:3 }}>
                        <span style={{ color:'var(--text-muted)' }}>{t}</span><b style={{ color:'var(--text)' }}>{v}%</b>
                      </div>
                      <div style={{ height:6, background:'var(--surface-alt)', borderRadius:4, overflow:'hidden' }}>
                        <div style={{ width:`${v}%`, height:'100%', background:c, borderRadius:4 }}/>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <button onClick={cta} style={{ ...btnPrimary, flex:1, justifyContent:'center', padding:'10px 0' }}>Continue learning</button>
                <button style={{ ...btnGhost, padding:'10px 14px' }}><Target size={16}/></button>
              </div>
            </div>
            <Mascot state="waving" size={120} className="hero-mascot"/>
          </div>
        </div>
      </section>

      {/* ============ STATS STRIP ============ */}
      <section style={{ borderTop:'1px solid var(--border)', borderBottom:'1px solid var(--border)', background:'var(--surface)' }}>
        <div style={{ ...wrap, display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))', gap:20, padding:'2rem 1.5rem' }}>
          {[['10k+','Active learners'],['94%','Completion rate'],['3.2×','Faster mastery'],['4.9★','Average rating']].map(([v,l])=>(
            <div key={l} style={{ textAlign:'center' }}>
              <div style={{ fontSize:'1.7rem', fontWeight:800, color:'var(--primary)', fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{v}</div>
              <div style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ============ HOW IT WORKS ============ */}
      <section id="how" style={sectionGap}>
        <div style={wrap}>
          <div style={{ textAlign:'center', marginBottom:'2.8rem' }}>
            <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 10px' }}>How AdaptIQ works</h2>
            <p style={{ color:'var(--text-muted)', margin:0 }}>From first quiz to mastered topic in four steps</p>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))', gap:18, position:'relative' }}>
            {STEPS.map((s,i)=>(
              <div key={s.n} style={{ position:'relative', background:'var(--surface)', border:'1px solid var(--border)', borderRadius:16, padding:'1.5rem', boxShadow:'var(--shadow-card)' }}>
                <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:12 }}>
                  <div style={{ width:40, height:40, borderRadius:12, background:'color-mix(in srgb, var(--primary) 12%, transparent)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <s.icon size={20} color="var(--primary)"/>
                  </div>
                  <span style={{ fontSize:'0.75rem', fontWeight:700, color:'var(--text-faint)' }}>STEP {s.n}</span>
                </div>
                <h3 style={{ fontSize:'1.02rem', margin:'0 0 6px', color:'var(--text)' }}>{s.title}</h3>
                <p style={{ fontSize:'0.85rem', color:'var(--text-muted)', margin:0, lineHeight:1.55 }}>{s.text}</p>
                {i < STEPS.length-1 && <div className="hidden lg:block" style={{ position:'absolute', top:32, right:-16, width:16, borderTop:'2px dashed var(--border-strong)' }}/>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FEATURES ============ */}
      <section id="features" style={{ ...sectionGap, background:'var(--surface)', borderTop:'1px solid var(--border)', borderBottom:'1px solid var(--border)' }}>
        <div style={wrap}>
          <div style={{ textAlign:'center', marginBottom:'2.8rem' }}>
            <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 10px' }}>Everything a self-learner needs</h2>
            <p style={{ color:'var(--text-muted)', margin:0 }}>One calm workspace for notes, tests, tutor and progress</p>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))', gap:16 }}>
            {FEATURES.map(f=>(
              <div key={f.title} className="feat-card" style={{ background:'var(--bg)', border:'1px solid var(--border)', borderRadius:16, padding:'1.4rem', transition:'transform 200ms ease, box-shadow 200ms ease' }}>
                <div style={{ width:42, height:42, borderRadius:12, background:'var(--surface)', border:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'center', marginBottom:12 }}>
                  <f.icon size={20} color="var(--primary)"/>
                </div>
                <h3 style={{ fontSize:'0.98rem', margin:'0 0 6px' }}>{f.title}</h3>
                <p style={{ fontSize:'0.84rem', color:'var(--text-muted)', margin:0, lineHeight:1.55 }}>{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ LEARNING PATHS ============ */}
      <section id="paths" style={sectionGap}>
        <div style={wrap}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-end', flexWrap:'wrap', gap:12, marginBottom:'2rem' }}>
            <div>
              <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 8px' }}>Popular learning paths</h2>
              <p style={{ color:'var(--text-muted)', margin:0 }}>Structured roadmaps with live progress tracking</p>
            </div>
            <button onClick={cta} style={{ ...btnGhost, fontSize:'0.85rem' }}>Browse all paths <ArrowRight size={14}/></button>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))', gap:16 }}>
            {PATHS.map(p=>(
              <div key={p.title} className="feat-card" style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:16, padding:'1.4rem', boxShadow:'var(--shadow-card)' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
                  <span style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--primary)', background:'color-mix(in srgb, var(--primary) 12%, transparent)', padding:'3px 10px', borderRadius:999 }}>{p.cat}</span>
                  <span style={{ fontSize:'0.78rem', color:'var(--text-faint)' }}>{p.time}</span>
                </div>
                <h3 style={{ fontSize:'1.05rem', margin:'0 0 4px' }}>{p.title}</h3>
                <div style={{ fontSize:'0.8rem', color:'var(--text-muted)', marginBottom:14 }}>{p.level}</div>
                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ flex:1, height:8, background:'var(--surface-alt)', borderRadius:6, overflow:'hidden' }}>
                    <div style={{ width:`${p.mastery}%`, height:'100%', background:'linear-gradient(90deg,var(--primary),var(--secondary))', borderRadius:6 }}/>
                  </div>
                  <span style={{ fontSize:'0.78rem', fontWeight:700, color:'var(--text)' }}>{p.mastery}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ GAMIFICATION ============ */}
      <section style={{ ...sectionGap, background:'var(--surface)', borderTop:'1px solid var(--border)', borderBottom:'1px solid var(--border)' }}>
        <div style={{ ...wrap, display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))', gap:32, alignItems:'center' }}>
          <div>
            <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 12px' }}>Progress you can feel</h2>
            <p style={{ color:'var(--text-muted)', margin:'0 0 22px', fontSize:'0.95rem' }}>
              Streaks, XP and badges turn consistency into a habit. Every quiz, note and revision earns toward your next milestone.
            </p>
            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
              {[['5-day streak','Keep it going — your best week yet'],['+120 XP today','Quiz mastery bonus unlocked'],['New badge: Scholar','250 questions answered']].map(([t,d])=>(
                <div key={t} style={{ display:'flex', alignItems:'center', gap:12, background:'var(--bg)', border:'1px solid var(--border)', borderRadius:12, padding:'10px 14px' }}>
                  <div style={{ width:36, height:36, borderRadius:10, background:'var(--warning-tint)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                    <Trophy size={17} color="var(--warning)"/>
                  </div>
                  <div>
                    <div style={{ fontSize:'0.88rem', fontWeight:700, color:'var(--text)' }}>{t}</div>
                    <div style={{ fontSize:'0.78rem', color:'var(--text-muted)' }}>{d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display:'flex', justifyContent:'center', gap:14, flexWrap:'wrap' }}>
            {[
              [Flame,'#FFB020','Streak'],[Star,'#5B5BD6','XP'],[Trophy,'#14B8A6','Mastery'],
              [Rocket,'#EF4444','Fast learner'],[Brain,'#8B8CFF','Recall'],[BookOpen,'#22C55E','Reader'],
              [Lightbulb,'#FFB020','Idea'],[GraduationCap,'#5B5BD6','Grad'],[Shield,'#14B8A6','Consistent'],[Zap,'#F59E0B','Quick win'],
            ].map(([Icon,c,label],i)=>(
              <div key={label} title={label} style={{
                width:74, height:74, borderRadius:20, background:'var(--bg)', border:'1px solid var(--border)',
                display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4,
                boxShadow:'var(--shadow-card)', transform:`rotate(${(i%3-1)*3}deg)`,
              }}>
                <Icon size={26} color={c}/>
                <span style={{ fontSize:'0.62rem', fontWeight:600, color:'var(--text-muted)' }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ TESTIMONIALS ============ */}
      <section style={sectionGap}>
        <div style={wrap}>
          <div style={{ textAlign:'center', marginBottom:'2.4rem' }}>
            <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 10px' }}>Loved by learners</h2>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))', gap:16 }}>
            {TESTIMONIALS.map(t=>(
              <figure key={t.name} style={{ margin:0, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:16, padding:'1.5rem', boxShadow:'var(--shadow-card)' }}>
                <div style={{ display:'flex', gap:3, marginBottom:12 }}>
                  {[0,1,2,3,4].map(i=><Star key={i} size={15} color="var(--accent)" fill="var(--accent)"/>)}
                </div>
                <blockquote style={{ margin:'0 0 14px', fontSize:'0.92rem', color:'var(--text)', lineHeight:1.6 }}>&ldquo;{t.quote}&rdquo;</blockquote>
                <figcaption style={{ display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ width:36, height:36, borderRadius:'50%', background:'linear-gradient(135deg,var(--primary),var(--secondary))', color:'var(--on-primary)', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, fontSize:'0.85rem' }}>{t.name[0]}</div>
                  <div>
                    <div style={{ fontSize:'0.85rem', fontWeight:700 }}>{t.name}</div>
                    <div style={{ fontSize:'0.75rem', color:'var(--text-faint)' }}>{t.role}</div>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PRICING ============ */}
      <section id="pricing" style={{ ...sectionGap, background:'var(--surface)', borderTop:'1px solid var(--border)', borderBottom:'1px solid var(--border)' }}>
        <div style={wrap}>
          <div style={{ textAlign:'center', marginBottom:'2rem' }}>
            <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 10px' }}>Simple pricing</h2>
            <p style={{ color:'var(--text-muted)', margin:'0 0 18px' }}>Start free. Upgrade when you're ready.</p>
            <div style={{ display:'inline-flex', background:'var(--surface-alt)', borderRadius:999, padding:4 }}>
              {[['Monthly',false],['Yearly',true]].map(([l,v])=>(
                <button key={l} onClick={()=>setYearly(v)} style={{ border:'none', cursor:'pointer', padding:'7px 18px', borderRadius:999, fontSize:'0.82rem', fontWeight:600,
                  background: yearly===v ? 'var(--surface)' : 'transparent', color: yearly===v ? 'var(--text)' : 'var(--text-muted)',
                  boxShadow: yearly===v ? 'var(--shadow-card)' : 'none' }}>{l}{v && <span style={{ color:'var(--secondary-deep)', marginLeft:5 }}>−20%</span>}</button>
              ))}
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(250px,1fr))', gap:18, alignItems:'stretch' }}>
            {PLANS.map(p=>{
              const price = yearly ? Math.round(p.price*0.8) : p.price
              return (
                <div key={p.name} className="feat-card" style={{
                  background:'var(--bg)', border:`1.5px solid ${p.hot?'var(--primary)':'var(--border)'}`,
                  borderRadius:20, padding:'1.8rem', position:'relative',
                  boxShadow: p.hot ? '0 8px 30px color-mix(in srgb, var(--primary) 22%, transparent)' : 'var(--shadow-card)',
                  transform: p.hot ? 'translateY(-6px)' : 'none',
                }}>
                  {p.hot && <div style={{ position:'absolute', top:-12, left:'50%', transform:'translateX(-50%)', background:'var(--primary)', color:'var(--on-primary)', fontSize:'0.7rem', fontWeight:700, padding:'4px 14px', borderRadius:999, whiteSpace:'nowrap' }}>MOST POPULAR</div>}
                  <div style={{ fontWeight:700, fontSize:'1.05rem', marginBottom:4 }}>{p.name}</div>
                  <div style={{ marginBottom:16 }}>
                    <span style={{ fontSize:'2.1rem', fontWeight:800, color:'var(--text)', fontFamily:"'Plus Jakarta Sans',sans-serif" }}>${price}</span>
                    <span style={{ fontSize:'0.82rem', color:'var(--text-faint)' }}> /mo{yearly && price>0 ? ', billed yearly' : ''}</span>
                  </div>
                  <ul style={{ listStyle:'none', margin:'0 0 20px', padding:0, display:'flex', flexDirection:'column', gap:10 }}>
                    {p.perks.map(k=>(
                      <li key={k} style={{ display:'flex', gap:9, fontSize:'0.86rem', color:'var(--text-muted)', alignItems:'flex-start' }}>
                        <Check size={15} color="var(--secondary-deep)" style={{ marginTop:3, flexShrink:0 }}/>{k}
                      </li>
                    ))}
                  </ul>
                  <button onClick={cta} style={p.hot ? btnPrimary : btnGhost}>{p.price===0?'Start free':'Choose '+p.name}</button>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ============ FAQ ============ */}
      <section id="faq" style={sectionGap}>
        <div style={{ ...wrap, maxWidth:720 }}>
          <h2 style={{ fontSize:'clamp(1.6rem,3vw,2.1rem)', margin:'0 0 1.8rem', textAlign:'center' }}>Frequently asked questions</h2>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {FAQS.map(([q,a],i)=>(
              <div key={i} style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, overflow:'hidden' }}>
                <button onClick={()=>setOpenFaq(openFaq===i?-1:i)} aria-expanded={openFaq===i}
                  style={{ width:'100%', display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, padding:'1rem 1.2rem',
                    background:'none', border:'none', cursor:'pointer', textAlign:'left', fontFamily:"'Plus Jakarta Sans',sans-serif",
                    fontWeight:600, fontSize:'0.95rem', color:'var(--text)' }}>
                  {q}
                  <ChevronDown size={18} color="var(--text-faint)" style={{ transform: openFaq===i?'rotate(180deg)':'none', transition:'transform 200ms ease', flexShrink:0 }}/>
                </button>
                {openFaq===i && <p style={{ margin:0, padding:'0 1.2rem 1.1rem', fontSize:'0.88rem', color:'var(--text-muted)', lineHeight:1.65 }}>{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FINAL CTA ============ */}
      <section style={{ padding:'4rem 0 5rem' }}>
        <div style={{ ...wrap }}>
          <div style={{
            background:'linear-gradient(135deg,var(--hero-1),var(--hero-2))', borderRadius:28,
            padding:'3rem 2rem', textAlign:'center', color:'#fff', position:'relative', overflow:'hidden',
          }}>
            <div style={{ position:'absolute', top:-60, right:-60, width:240, height:240, borderRadius:'50%', background:'radial-gradient(circle, rgba(255,255,255,0.08), transparent 70%)' }}/>
            <Mascot state="celebrating" size={110} style={{ margin:'0 auto 10px', position:'relative' }}/>
            <h2 style={{ fontSize:'clamp(1.7rem,4vw,2.4rem)', margin:'0 0 12px', color:'#fff' }}>Ready to learn smarter?</h2>
            <p style={{ color:'rgba(255,255,255,0.75)', margin:'0 auto 26px', maxWidth:'44ch' }}>Your personalized path is one quiz away. Free forever plan included.</p>
            <button onClick={cta} style={{ ...btnPrimary, background:'#fff', color:'var(--primary-deep)', padding:'13px 30px', fontSize:'0.95rem' }}>
              {user ? 'Continue learning' : 'Start learning free'} <ArrowRight size={16}/>
            </button>
          </div>
        </div>
      </section>

      {/* ============ FOOTER ============ */}
      <footer style={{ borderTop:'1px solid var(--border)', background:'var(--surface)', padding:'2.5rem 0 2rem' }}>
        <div style={{ ...wrap }}>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:28, marginBottom:28 }}>
            <div>
              <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
                <div style={{ width:30, height:30, borderRadius:9, background:'linear-gradient(135deg,var(--primary),var(--primary-deep))', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <Brain size={15} color="var(--on-primary)"/>
                </div>
                <span style={{ fontWeight:800, color:'var(--text)', fontFamily:"'Plus Jakarta Sans',sans-serif" }}>AdaptIQ</span>
              </div>
              <p style={{ fontSize:'0.82rem', color:'var(--text-muted)', margin:0, maxWidth:'30ch' }}>The AI learning companion that adapts to you.</p>
            </div>
            {[
              ['Product', ['Features','Learning paths','Pricing','Changelog']],
              ['Company', ['About','Blog','Careers','Contact']],
              ['Resources', ['Help center','Community','API docs','Status']],
            ].map(([h,links])=>(
              <div key={h}>
                <div style={{ fontSize:'0.78rem', fontWeight:700, color:'var(--text)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>{h}</div>
                <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                  {links.map(l=><a key={l} href="#" style={{ fontSize:'0.85rem', color:'var(--text-muted)', textDecoration:'none' }}>{l}</a>)}
                </div>
              </div>
            ))}
            <div>
              <div style={{ fontSize:'0.78rem', fontWeight:700, color:'var(--text)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>Stay in the loop</div>
              <div style={{ display:'flex', gap:8 }}>
                <input placeholder="Email address" style={{ flex:1, minWidth:0, padding:'9px 12px', borderRadius:10, border:'1px solid var(--border)', background:'var(--bg)', color:'var(--text)', fontSize:'0.82rem', outline:'none' }}/>
                <button style={{ ...btnPrimary, padding:'9px 14px', borderRadius:10 }} aria-label="Subscribe"><Mail size={15}/></button>
              </div>
              <div style={{ display:'flex', gap:10, marginTop:16 }}>
                {[Twitter,Github,Linkedin].map((I,i)=>(
                  <a key={i} href="#" aria-label="Social link" style={{ width:34, height:34, borderRadius:10, border:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', textDecoration:'none' }}><I size={15}/></a>
                ))}
              </div>
            </div>
          </div>
          <div style={{ borderTop:'1px solid var(--border)', paddingTop:18, display:'flex', justifyContent:'space-between', flexWrap:'wrap', gap:10, fontSize:'0.78rem', color:'var(--text-faint)' }}>
            <span>© {new Date().getFullYear()} AdaptIQ. All rights reserved.</span>
            <span style={{ display:'flex', gap:16 }}>
              <a href="#" style={{ color:'var(--text-faint)', textDecoration:'none' }}>Privacy</a>
              <a href="#" style={{ color:'var(--text-faint)', textDecoration:'none' }}>Terms</a>
              <a href="#" style={{ color:'var(--text-faint)', textDecoration:'none' }}>Cookies</a>
            </span>
          </div>
        </div>
      </footer>

      <style>{`
        .feat-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lift) !important; }
        .hero-mascot { position:absolute; right:-10px; bottom:-14px; }
        @media (max-width: 720px) { .hero-mascot { display:none; } }
        @media (prefers-reduced-motion: reduce) { .feat-card { transition:none !important; } }
      `}</style>
    </div>
  )
}

const btnPrimary = {
  display:'inline-flex', alignItems:'center', gap:8, padding:'11px 22px',
  background:'linear-gradient(135deg,var(--primary),var(--primary-deep))',
  color:'var(--on-primary)', border:'none', borderRadius:999, fontWeight:700,
  fontSize:'0.9rem', cursor:'pointer', fontFamily:"'Plus Jakarta Sans',sans-serif",
  boxShadow:'0 4px 18px color-mix(in srgb, var(--primary) 35%, transparent)',
}
const btnGhost = {
  display:'inline-flex', alignItems:'center', gap:8, padding:'11px 22px',
  background:'var(--surface)', color:'var(--text)', border:'1px solid var(--border)',
  borderRadius:999, fontWeight:600, fontSize:'0.9rem', cursor:'pointer',
  fontFamily:"'Plus Jakarta Sans',sans-serif",
}
