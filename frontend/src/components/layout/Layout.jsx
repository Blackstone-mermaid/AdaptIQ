import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { LayoutDashboard, Brain, BarChart2, Trophy, User, LogOut, Flame, Zap, BookOpen } from 'lucide-react'

const NAV = [
  { to:'/dashboard', icon:LayoutDashboard, label:'Dashboard' },
  { to:'/rooms',     icon:BookOpen,        label:'Study Rooms' },
  { to:'/quiz',      icon:Brain,           label:'Quiz' },
  { to:'/analytics', icon:BarChart2,       label:'Analytics' },
  { to:'/progress',  icon:Trophy,          label:'Progress' },
  { to:'/profile',   icon:User,            label:'Profile' },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  return (
    <div style={{minHeight:'100vh',background:'#F5F4FE'}}>
      <nav style={{background:'#fff',borderBottom:'1px solid rgba(127,119,221,0.12)',height:60,display:'flex',alignItems:'center',justifyContent:'space-between',padding:'0 1.5rem',position:'sticky',top:0,zIndex:100,boxShadow:'0 1px 12px rgba(83,74,183,0.07)'}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <div style={{width:34,height:34,background:'linear-gradient(135deg,#7F77DD,#534AB7)',borderRadius:10,display:'flex',alignItems:'center',justifyContent:'center'}}>
            <Brain size={18} color="#fff"/>
          </div>
          <span style={{fontWeight:700,fontSize:'1.05rem',color:'#3C3489'}}>SkillMate</span>
        </div>
        <div style={{display:'flex',gap:4}}>
          {NAV.map(({to,icon:Icon,label})=>(
            <NavLink key={to} to={to} style={({isActive})=>({display:'flex',alignItems:'center',gap:6,padding:'6px 14px',borderRadius:8,fontSize:'0.82rem',fontWeight:500,textDecoration:'none',color:isActive?'#534AB7':'#6B63A3',background:isActive?'#EEEDFE':'transparent',transition:'all 0.2s'})}>
              <Icon size={15}/><span className="hidden md:inline">{label}</span>
            </NavLink>
          ))}
        </div>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          {(user?.streak||0)>0&&<div style={{display:'flex',alignItems:'center',gap:5,background:'#FFF3E0',border:'1px solid #FFCC80',borderRadius:20,padding:'4px 10px',fontSize:'0.75rem',fontWeight:600,color:'#E65100'}}><Flame size={13}/>{user.streak}d</div>}
          <div style={{display:'flex',alignItems:'center',gap:5,background:'#EEEDFE',borderRadius:20,padding:'4px 10px',fontSize:'0.75rem',fontWeight:600,color:'#534AB7'}}><Zap size={13}/>{user?.xp||0} XP</div>
          <div style={{width:32,height:32,borderRadius:'50%',background:'linear-gradient(135deg,#7F77DD,#D4537E)',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontSize:12,fontWeight:700}}>{user?.username?.[0]?.toUpperCase()||'U'}</div>
          <button onClick={()=>{logout();navigate('/login')}} style={{background:'none',border:'none',cursor:'pointer',color:'#9D97C8',padding:4}}><LogOut size={16}/></button>
        </div>
      </nav>
      <main style={{maxWidth:1100,margin:'0 auto',padding:'2rem 1.5rem'}}><Outlet/></main>
    </div>
  )
}
