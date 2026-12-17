import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { roomsAPI, authAPI } from '../services/api'
import { BookOpen, Plus, Trash2, ChevronRight, GraduationCap, Loader2, UserPlus } from 'lucide-react'
import toast from 'react-hot-toast'

const card = { background:'#fff', borderRadius:16, padding:'1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const input = { width:'100%', padding:'0.65rem 0.85rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.88rem', fontFamily:'Sora,sans-serif', outline:'none', boxSizing:'border-box' }
const COLORS = ['#7F77DD','#1D9E75','#D4537E','#EF9F27','#534AB7','#0EA5E9','#8B5CF6','#EC4899']

export default function RoomsPage() {
  const navigate = useNavigate()
  const [rooms, setRooms] = useState([])
  const [subjects, setSubjects] = useState(null)   // null = loading
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [subject, setSubject] = useState('')
  const [desc, setDesc] = useState('')
  const [creating, setCreating] = useState(false)

  const load = () => {
    roomsAPI.list()
      .then(r => setRooms(r.data.rooms || []))
      .catch(() => toast.error('Failed to load study rooms'))
      .finally(() => setLoading(false))
  }
  useEffect(() => {
    load()
    authAPI.getSubjects()
      .then(r => setSubjects(r.data.subjects || []))
      .catch(() => setSubjects([]))
  }, [])

  const create = async () => {
    if (!subject) return toast.error('Select a subject')
    setCreating(true)
    try {
      await roomsAPI.create({ subject, description: desc.trim() || null })
      toast.success('Study room created')
      setShowCreate(false); setSubject(''); setDesc('')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Failed to create room')
    } finally { setCreating(false) }
  }

  const remove = async (id, roomName) => {
    if (!window.confirm(`Delete "${roomName}" and all its topics?`)) return
    try {
      await roomsAPI.remove(id)
      toast.success('Room deleted')
      load()
    } catch { toast.error('Delete failed') }
  }

  const ownedSubjects = new Set(rooms.map(r => (r.subject || r.name)))
  const availableSubjects = (subjects || []).filter(s => !ownedSubjects.has(s))
  const hasNoSubjects = subjects !== null && subjects.length === 0

  if (loading) return (
    <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}>
      <div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>
    </div>
  )

  return (
    <div style={{maxWidth:1100,margin:'0 auto',padding:'1.5rem'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1.4rem',flexWrap:'wrap',gap:12}}>
        <div>
          <h1 style={{fontSize:'1.5rem',fontWeight:700,color:'#3C3489',margin:0}}>Study Rooms</h1>
          <p style={{color:'#8B84B8',fontSize:'0.85rem',marginTop:4}}>Subjects → topic rooms → AI notes → adaptive tests → AI tutor</p>
        </div>
        {!hasNoSubjects && (
          <button onClick={() => setShowCreate(true)} disabled={availableSubjects.length === 0}
            title={availableSubjects.length === 0 ? 'You already have a room for every subject' : ''}
            style={{display:'flex',alignItems:'center',gap:8,background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:12,padding:'0.65rem 1.2rem',fontWeight:600,fontSize:'0.88rem',cursor: availableSubjects.length ? 'pointer':'not-allowed',fontFamily:'Sora,sans-serif',opacity: availableSubjects.length ? 1 : 0.55}}>
            <Plus size={16}/> New Study Room
          </button>
        )}
      </div>

      {hasNoSubjects ? (
        <div style={{...card,textAlign:'center',padding:'3rem'}}>
          <GraduationCap size={48} color="#B4ADEC" style={{marginBottom:12}}/>
          <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>No subjects yet</h3>
          <p style={{color:'#8B84B8',fontSize:'0.88rem',margin:'0 0 16px',maxWidth:420,marginLeft:'auto',marginRight:'auto'}}>
            You haven't added any subjects yet. Add a subject to create your first study room.
          </p>
          <button onClick={() => navigate('/profile')}
            style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.6rem 1.3rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'inline-flex',alignItems:'center',gap:8}}>
            <UserPlus size={15}/> Add Subjects
          </button>
        </div>
      ) : rooms.length === 0 && !showCreate ? (
        <div style={{...card,textAlign:'center',padding:'3rem'}}>
          <GraduationCap size={48} color="#B4ADEC" style={{marginBottom:12}}/>
          <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>No study rooms yet</h3>
          <p style={{color:'#8B84B8',fontSize:'0.88rem',margin:'0 0 16px'}}>
            Pick one of your subjects to create a dedicated study room for it.
          </p>
          <button onClick={() => setShowCreate(true)}
            style={{background:'#7F77DD',color:'#fff',border:'none',borderRadius:10,padding:'0.6rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
            Create your first room
          </button>
        </div>
      ) : (
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))',gap:16}}>
          {rooms.map((r, i) => {
            const c = COLORS[i % COLORS.length]
            return (
              <div key={r.id} style={{...card,cursor:'pointer',position:'relative'}}
                onClick={() => navigate(`/rooms/${r.id}`)}>
                <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between'}}>
                  <div style={{width:44,height:44,borderRadius:12,background:c+'18',display:'flex',alignItems:'center',justifyContent:'center'}}>
                    <BookOpen size={22} color={c}/>
                  </div>
                  <button onClick={e => { e.stopPropagation(); remove(r.id, r.name) }}
                    style={{background:'none',border:'none',color:'#C9C4E8',cursor:'pointer',padding:4}}>
                    <Trash2 size={15}/>
                  </button>
                </div>
                <h3 style={{margin:'0.8rem 0 4px',color:'#3C3489',fontSize:'1.05rem'}}>{r.subject || r.name}</h3>
                {r.description && <p style={{margin:'0 0 10px',color:'#8B84B8',fontSize:'0.8rem',lineHeight:1.4}}>{r.description}</p>}
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:8}}>
                  <span style={{fontSize:'0.78rem',color:'#6B63A3',background:'#F0EFFE',padding:'3px 10px',borderRadius:20}}>
                    {r.topic_count} topic{r.topic_count !== 1 ? 's' : ''}
                  </span>
                  {r.room_mastery > 0 && (
                    <span style={{fontSize:'0.78rem',fontWeight:600,color:'#1D9E75'}}>Mastery {Math.round(r.room_mastery)}%</span>
                  )}
                  <ChevronRight size={16} color="#B4ADEC"/>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showCreate && (
        <div style={{position:'fixed',inset:0,background:'rgba(60,52,137,0.35)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:200}}>
          <div style={{...card,width:440,maxWidth:'90vw'}}>
            <h3 style={{margin:'0 0 14px',color:'#3C3489'}}>New Study Room</h3>
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Subject</label>
            {availableSubjects.length === 0 ? (
              <p style={{fontSize:'0.85rem',color:'#8B84B8',background:'#F8F7FF',borderRadius:10,padding:'10px 12px',margin:'0 0 12px'}}>
                You already have a study room for every subject you've added.
                <button onClick={() => navigate('/profile')} style={{background:'none',border:'none',color:'#7F77DD',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',padding:0,marginLeft:4}}>Add more subjects →</button>
              </p>
            ) : (
              <select value={subject} onChange={e=>setSubject(e.target.value)} style={{...input,marginBottom:12,background:'#fff'}} autoFocus>
                <option value="">Select a subject…</option>
                {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Description (optional)</label>
            <textarea style={{...input,minHeight:70,resize:'vertical'}} placeholder="What will you learn here?" value={desc} onChange={e=>setDesc(e.target.value)}/>
            <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:16}}>
              <button onClick={() => setShowCreate(false)} style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>Cancel</button>
              <button onClick={create} disabled={creating || !subject}
                style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.55rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6,opacity: subject?1:0.6}}>
                {creating && <Loader2 size={14} className="spin"/>} Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
