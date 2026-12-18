import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ThemeToggle } from '../ui'
import {
  LayoutDashboard, Brain, BarChart2, Trophy, User, LogOut, BookOpen,
  Settings, Bell, Search, Menu, X, Flame, Target,
} from 'lucide-react'

const NAV = [
  { to:'/dashboard', icon:LayoutDashboard, label:'Dashboard' },
  { to:'/rooms',     icon:BookOpen,        label:'Study Rooms' },
  { to:'/quiz',      icon:Brain,           label:'AI Quiz' },
  { to:'/analytics', icon:BarChart2,       label:'Analytics' },
  { to:'/progress',  icon:Trophy,          label:'My Progress' },
  { to:'/profile',   icon:User,            label:'Profile' },
  { to:'/settings',  icon:Settings,        label:'Settings' },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState(false)
  const popRef = useRef(null)

  useEffect(() => {
    const sizes = { small:'14px', medium:'16px', large:'18px' }
    document.documentElement.style.fontSize = sizes[user?.font_size] || '16px'
  }, [user?.font_size])

  useEffect(() => {
    if (!notes) return
    const onKey = (e) => { if (e.key === 'Escape') setNotes(false) }
    const onClick = (e) => { if (popRef.current && !popRef.current.contains(e.target)) setNotes(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [notes])

  const search = (e) => {
    e.preventDefault()
    const q = query.trim()
    navigate(q ? `/rooms?q=${encodeURIComponent(q)}` : '/rooms')
    setOpen(false)
  }

  return (
    <div className="app-shell">
      <div className={`app-scrim${open ? ' show' : ''}`} onClick={() => setOpen(false)}/>
      <aside className={`app-sidebar${open ? ' open' : ''}`} aria-label="Primary navigation">
        <NavLink to="/dashboard" className="app-brand" onClick={() => setOpen(false)}>
          <div className="app-brand-mark"><Brain size={19} color="#fff"/></div>
          <span>AdaptIQ</span>
        </NavLink>
        <nav className="app-nav">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} onClick={() => setOpen(false)}
              className={({ isActive }) => isActive ? 'active' : undefined}>
              <Icon size={18} strokeWidth={1.9} color="#fff"/>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="app-side-foot">
          <button onClick={() => { navigate('/profile'); setOpen(false) }} aria-label="Open profile"
            style={{ display:'flex', alignItems:'center', gap:10, background:'none', border:'none', color:'#fff', cursor:'pointer', padding:0, flex:1, minWidth:0, textAlign:'left' }}>
            <div className="app-avatar">{user?.username?.[0]?.toUpperCase() || 'U'}</div>
            <div style={{ minWidth:0 }}>
              <div style={{ fontWeight:700, fontSize:'0.84rem', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{user?.username || 'Learner'}</div>
              <div style={{ fontSize:'0.72rem', opacity:0.78 }}>Lv {user?.level || 1} · {user?.xp || 0} XP</div>
            </div>
          </button>
          <button onClick={() => { navigate('/settings'); setOpen(false) }} aria-label="Settings" title="Settings"
            style={{ background: location.pathname === '/settings' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)', border:'none', color:'#fff', borderRadius:10, width:32, height:32, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <Settings size={15}/>
          </button>
          <button onClick={() => { logout(); navigate('/login') }} aria-label="Log out" title="Log out"
            style={{ background:'rgba(255,255,255,0.1)', border:'none', color:'#fff', borderRadius:10, width:32, height:32, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <LogOut size={15}/>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <button className="app-icon-btn app-menu" onClick={() => setOpen(o => !o)} aria-label="Open menu">
            {open ? <X size={18}/> : <Menu size={18}/>}
          </button>
          <form className="app-search" onSubmit={search}>
            <Search size={16} color="var(--text-faint)"/>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search study rooms and topics…" aria-label="Search study rooms"/>
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search"
                style={{ background:'none', border:'none', color:'var(--text-faint)', cursor:'pointer', padding:2, display:'flex' }}>
                <X size={14}/>
              </button>
            )}
          </form>
          <div style={{ marginLeft:'auto', display:'flex', alignItems:'center', gap:10 }}>
            <div ref={popRef} style={{ position:'relative' }}>
              <button className="app-icon-btn" aria-label="Notifications" aria-expanded={notes} onClick={() => setNotes(n => !n)}>
                <Bell size={17}/>
                {(user?.streak || 0) > 0 && <span style={{ position:'absolute', top:9, right:9, width:8, height:8, borderRadius:'50%', background:'#FFB38A', border:'1.5px solid var(--surface)' }}/>}
              </button>
              {notes && (
                <div className="notice-pop">
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                    <span style={{ fontWeight:700, fontSize:'0.86rem', color:'var(--text)' }}>Notifications</span>
                    <span style={{ fontSize:'0.72rem', color:'var(--text-faint)' }}>Today</span>
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    <div style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'8px 10px', borderRadius:12, background:'var(--warning-tint)' }}>
                      <Flame size={16} color="var(--warning)" style={{ marginTop:2, flexShrink:0 }}/>
                      <p style={{ margin:0, fontSize:'0.79rem', color:'var(--text-soft)', lineHeight:1.45 }}>
                        {(user?.streak || 0) > 0
                          ? `You are on a ${user.streak}-day learning streak. Complete a quick session today to keep it active.`
                          : 'Start a short quiz or open a study room today to kick off your streak.'}
                      </p>
                    </div>
                    <div style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'8px 10px', borderRadius:12, background:'var(--info-tint)' }}>
                      <Target size={16} color="var(--info-deep, #2E6FA8)" style={{ marginTop:2, flexShrink:0 }}/>
                      <p style={{ margin:0, fontSize:'0.79rem', color:'var(--text-soft)', lineHeight:1.45 }}>
                        Daily target: {user?.daily_minutes || 30} minutes.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <ThemeToggle/>
            <button onClick={() => navigate('/profile')} aria-label="Profile" title={user?.username || 'Profile'} className="app-avatar"
              style={{ width:40, height:40, border:'2px solid var(--surface)', boxShadow:'var(--shadow-card)', cursor:'pointer' }}>
              {user?.username?.[0]?.toUpperCase() || 'U'}
            </button>
          </div>
        </header>
        <main className="app-content"><Outlet/></main>
      </div>
    </div>
  )
}
