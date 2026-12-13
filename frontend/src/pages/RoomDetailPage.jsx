import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { roomsAPI } from '../services/api'
import { ArrowLeft, Plus, Trash2, BookOpen, Target, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'

const card = { background:'#fff', borderRadius:16, padding:'1.2rem 1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const input = { width:'100%', padding:'0.6rem 0.85rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.88rem', fontFamily:'Sora,sans-serif', outline:'none', boxSizing:'border-box' }

export default function RoomDetailPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [tName, setTName] = useState('')
  const [tDesc, setTDesc] = useState('')
  const [tGoal, setTGoal] = useState('')
  const [creating, setCreating] = useState(false)

  const load = () => {
    roomsAPI.get(roomId)
      .then(r => setRoom(r.data))
      .catch(() => { toast.error('Room not found'); navigate('/rooms') })
      .finally(() => setLoading(false))
  }
  useEffect(load, [roomId])

  const createTopic = async () => {
    if (!tName.trim()) return toast.error('Enter a topic name')
    setCreating(true)
    try {
      const r = await roomsAPI.createTopic(roomId, {
        name: tName.trim(),
        description: tDesc.trim() || null,
        learning_goal: tGoal.trim() || null,
      })
      toast.success('Topic room created — open it to upload material & generate notes')
      setShowCreate(false); setTName(''); setTDesc(''); setTGoal('')
      navigate(`/topics/${r.data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Failed to create topic')
    } finally { setCreating(false) }
  }

  const removeTopic = async (id, name) => {
    if (!window.confirm(`Delete topic "${name}"?`)) return
    try { await roomsAPI.get(roomId); /* noop */ } catch {}
    try {
      const { topicsAPI } = await import('../services/api')
      await topicsAPI.remove(id)
      toast.success('Topic deleted')
      load()
    } catch { toast.error('Delete failed') }
  }

  if (loading) return (
    <div style={{display:'flex',justifyContent:'center',padding:'4rem'}}>
      <div style={{width:36,height:36,border:'3px solid #EEEDFE',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>
    </div>
  )
  if (!room) return null

  const avgMastery = room.topics.length
    ? Math.round(room.topics.reduce((s, t) => s + t.mastery_score, 0) / room.topics.length)
    : 0

  return (
    <div style={{maxWidth:1000,margin:'0 auto',padding:'1.5rem'}}>
      <button onClick={() => navigate('/rooms')} style={{display:'flex',alignItems:'center',gap:6,background:'none',border:'none',color:'#7F77DD',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.85rem',marginBottom:14}}>
        <ArrowLeft size={15}/> All Study Rooms
      </button>

      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'1.4rem',flexWrap:'wrap',gap:12}}>
        <div>
          <h1 style={{fontSize:'1.5rem',fontWeight:700,color:'#3C3489',margin:0}}>{room.name}</h1>
          {room.description && <p style={{color:'#8B84B8',fontSize:'0.85rem',marginTop:4}}>{room.description}</p>}
          <div style={{display:'flex',gap:10,marginTop:8}}>
            <span style={{fontSize:'0.78rem',color:'#6B63A3',background:'#F0EFFE',padding:'3px 10px',borderRadius:20}}>{room.topics.length} topics</span>
            {avgMastery > 0 && <span style={{fontSize:'0.78rem',fontWeight:600,color:'#1D9E75',background:'#E1F5EE',padding:'3px 10px',borderRadius:20}}>Avg mastery {avgMastery}%</span>}
          </div>
        </div>
        <button onClick={() => setShowCreate(true)}
          style={{display:'flex',alignItems:'center',gap:8,background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:12,padding:'0.65rem 1.2rem',fontWeight:600,fontSize:'0.88rem',cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
          <Plus size={16}/> New Topic Room
        </button>
      </div>

      {room.topics.length === 0 && (
        <div style={{...card,textAlign:'center',padding:'2.5rem'}}>
          <BookOpen size={40} color="#B4ADEC" style={{marginBottom:10}}/>
          <p style={{color:'#8B84B8',fontSize:'0.88rem',margin:0}}>No topic rooms yet. Create one — by name, description, or file upload.</p>
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:14}}>
        {room.topics.map(t => (
          <div key={t.id} style={card}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
              <div>
                <h3 style={{margin:0,color:'#3C3489',fontSize:'1rem',cursor:'pointer'}} onClick={() => navigate(`/topics/${t.id}`)}>{t.name}</h3>
                {t.learning_goal && <span style={{fontSize:'0.72rem',color:'#7F77DD',background:'#EEEDFE',padding:'2px 8px',borderRadius:12}}>{t.learning_goal}</span>}
              </div>
              <button onClick={() => removeTopic(t.id, t.name)} style={{background:'none',border:'none',color:'#C9C4E8',cursor:'pointer',padding:4}}>
                <Trash2 size={14}/>
              </button>
            </div>
            {t.description && <p style={{color:'#8B84B8',fontSize:'0.8rem',margin:'8px 0',lineHeight:1.4}}>{t.description}</p>}
            <div style={{display:'flex',gap:12,alignItems:'center',marginTop:10,flexWrap:'wrap'}}>
              <span style={{fontSize:'0.75rem',color: t.status === 'ready' ? '#1D9E75' : '#EF9F27', fontWeight:600}}>
                {t.status === 'ready' ? '● Ready' : t.status === 'processing' ? '◐ Processing' : '○ New'}
              </span>
              <span style={{fontSize:'0.75rem',color:'#6B63A3'}}>Mastery {Math.round(t.mastery_score)}%</span>
              <span style={{fontSize:'0.75rem',color:'#6B63A3'}}>{t.attempts} attempts</span>
              <button onClick={() => navigate(`/topics/${t.id}`)}
                style={{marginLeft:'auto',background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:8,padding:'4px 12px',fontSize:'0.78rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
                Open →
              </button>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div style={{position:'fixed',inset:0,background:'rgba(60,52,137,0.35)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:200}}>
          <div style={{...card,width:460,maxWidth:'92vw'}}>
            <h3 style={{margin:'0 0 4px',color:'#3C3489'}}>New Topic Room</h3>
            <p style={{color:'#8B84B8',fontSize:'0.8rem',margin:'0 0 14px'}}>Create by name + description, then upload files inside the topic.</p>
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Topic name *</label>
            <input style={{...input,marginBottom:10}} placeholder='e.g. "Graph Theory", "AVL Trees"' value={tName} onChange={e=>setTName(e.target.value)} autoFocus/>
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Description / goal</label>
            <textarea style={{...input,minHeight:56,resize:'vertical'}} placeholder='e.g. "Interview-focused prep on graph algorithms"' value={tDesc} onChange={e=>setTDesc(e.target.value)}/>
            <input style={{...input,marginTop:10}} placeholder='Learning goal (optional): "interview prep", "exam", "concepts"' value={tGoal} onChange={e=>setTGoal(e.target.value)}/>
            <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:16}}>
              <button onClick={() => setShowCreate(false)} style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>Cancel</button>
              <button onClick={createTopic} disabled={creating}
                style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.55rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6}}>
                {creating && <Loader2 size={14} className="spin"/>} Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
