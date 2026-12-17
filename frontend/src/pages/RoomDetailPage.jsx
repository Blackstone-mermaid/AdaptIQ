import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { roomsAPI, topicsAPI } from '../services/api'
import { ArrowLeft, Plus, Trash2, BookOpen, Target, Loader2, Upload, FileText, Brain, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'

const card = { background:'#fff', borderRadius:16, padding:'1.2rem 1.3rem', boxShadow:'0 2px 16px rgba(83,74,183,0.10)', border:'1px solid rgba(127,119,221,0.09)' }
const input = { width:'100%', padding:'0.6rem 0.85rem', borderRadius:10, border:'1px solid rgba(127,119,221,0.25)', fontSize:'0.88rem', fontFamily:'Sora,sans-serif', outline:'none', boxSizing:'border-box' }
const ACCEPT = '.pdf,.docx,.pptx,.txt,.md'

export default function RoomDetailPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [tName, setTName] = useState('')
  const [tDesc, setTDesc] = useState('')
  const [tGoal, setTGoal] = useState('')
  const [files, setFiles] = useState([])
  const [genNotes, setGenNotes] = useState(true)
  const [creating, setCreating] = useState(false)
  const [step, setStep] = useState('')   // '', 'uploading', 'notes'
  const fileRef = useRef(null)

  const load = () => {
    roomsAPI.get(roomId)
      .then(r => setRoom(r.data))
      .catch(() => { toast.error('Room not found'); navigate('/rooms') })
      .finally(() => setLoading(false))
  }
  useEffect(load, [roomId])

  const pickFiles = (e) => {
    const list = Array.from(e.target.files || [])
    setFiles(prev => {
      const names = new Set(prev.map(f => f.name))
      return [...prev, ...list.filter(f => !names.has(f.name))].slice(0, 10)
    })
    e.target.value = ''
  }

  const createTopic = async () => {
    if (!tName.trim()) return toast.error('Enter a topic name')
    setCreating(true)
    try {
      const r = await roomsAPI.createTopic(roomId, {
        name: tName.trim(),
        description: tDesc.trim() || null,
        learning_goal: tGoal.trim() || null,
      })
      const topicId = r.data.id

      // upload any selected materials (multi-file batch)
      if (files.length) {
        setStep('uploading')
        try {
          const up = await topicsAPI.uploadBatch(topicId, files)
          const ok = up.data?.indexed ?? 0
          const failed = (up.data?.results || []).filter(x => x.status === 'failed')
          if (ok) toast.success(`${ok} file${ok>1?'s':''} uploaded & indexed`)
          failed.forEach(f => toast.error(`${f.filename}: ${f.error}`, { duration: 5000 }))
        } catch (e) {
          toast.error(e.response?.data?.detail || 'Some uploads failed — you can retry in the topic')
        }
      }

      // generate notes if requested (only when there's something to work with)
      if (genNotes && (files.length || tDesc.trim())) {
        setStep('notes')
        try {
          await topicsAPI.generateNotes(topicId)
          toast.success('Topic created — study notes generated!')
        } catch (e) {
          toast.error(e.response?.data?.detail || 'Notes generation failed — you can retry inside the topic')
        }
      } else {
        toast.success('Topic created')
      }

      setShowCreate(false); setTName(''); setTDesc(''); setTGoal(''); setFiles([]); setStep('')
      navigate(`/topics/${topicId}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Failed to create topic')
    } finally { setCreating(false); setStep('') }
  }

  const removeTopic = async (id, name) => {
    if (!window.confirm(`Delete topic "${name}"?`)) return
    try {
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
          <h1 style={{fontSize:'1.5rem',fontWeight:700,color:'#3C3489',margin:0}}>{room.subject || room.name}</h1>
          {room.description && <p style={{color:'#8B84B8',fontSize:'0.85rem',marginTop:4}}>{room.description}</p>}
          <div style={{display:'flex',gap:10,marginTop:8}}>
            <span style={{fontSize:'0.78rem',color:'#6B63A3',background:'#F0EFFE',padding:'3px 10px',borderRadius:20}}>{room.topics.length} topics</span>
            {avgMastery > 0 && <span style={{fontSize:'0.78rem',fontWeight:600,color:'#1D9E75',background:'#E1F5EE',padding:'3px 10px',borderRadius:20}}>Avg mastery {avgMastery}%</span>}
          </div>
        </div>
        <button onClick={() => setShowCreate(true)}
          style={{display:'flex',alignItems:'center',gap:8,background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:12,padding:'0.65rem 1.2rem',fontWeight:600,fontSize:'0.88rem',cursor:'pointer',fontFamily:'Sora,sans-serif'}}>
          <Plus size={16}/> Add Topic
        </button>
      </div>

      {room.topics.length === 0 && (
        <div style={{...card,textAlign:'center',padding:'2.5rem'}}>
          <BookOpen size={40} color="#B4ADEC" style={{marginBottom:10}}/>
          <h3 style={{color:'#3C3489',margin:'0 0 6px'}}>No topics yet</h3>
          <p style={{color:'#8B84B8',fontSize:'0.88rem',margin:'0 0 14px'}}>Add your first topic — upload study materials and let AI generate detailed notes.</p>
          <button onClick={() => setShowCreate(true)}
            style={{background:'#7F77DD',color:'#fff',border:'none',borderRadius:10,padding:'0.55rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'inline-flex',alignItems:'center',gap:6}}>
            <Plus size={15}/> Add Topic
          </button>
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))',gap:14}}>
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
            <div style={{display:'flex',gap:8,alignItems:'center',marginTop:10,flexWrap:'wrap'}}>
              <span style={{fontSize:'0.75rem',color: t.status === 'ready' ? '#1D9E75' : '#EF9F27', fontWeight:600}}>
                {t.status === 'ready' ? '● Ready' : t.status === 'processing' ? '◐ Processing' : '○ New'}
              </span>
              {t.notes_saved ? (
                <span style={{fontSize:'0.72rem',color:'#1D9E75',background:'#E1F5EE',padding:'2px 8px',borderRadius:12,display:'inline-flex',alignItems:'center',gap:4}}>
                  <CheckCircle size={11}/> Notes v{t.notes_version}
                  {t.draft_modified && <span style={{color:'#EF9F27'}}>(draft changed)</span>}
                </span>
              ) : (
                <span style={{fontSize:'0.72rem',color:'#8B84B8',background:'#F0EFFE',padding:'2px 8px',borderRadius:12}}>No saved notes</span>
              )}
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
          <div style={{...card,width:520,maxWidth:'94vw',maxHeight:'88vh',overflowY:'auto'}}>
            <h3 style={{margin:'0 0 4px',color:'#3C3489'}}>Add Topic — {room.subject || room.name}</h3>
            <p style={{color:'#8B84B8',fontSize:'0.8rem',margin:'0 0 14px'}}>Name the topic, optionally attach study materials (up to 10 files), and AI will generate detailed notes.</p>
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Topic name *</label>
            <input style={{...input,marginBottom:10}} placeholder='e.g. "Process Synchronization", "Normalization"' value={tName} onChange={e=>setTName(e.target.value)} autoFocus/>
            <label style={{fontSize:'0.8rem',color:'#6B63A3',display:'block',marginBottom:4}}>Description (optional)</label>
            <textarea style={{...input,minHeight:56,resize:'vertical'}} placeholder='e.g. "Explain semaphores, mutexes, race conditions and critical sections"' value={tDesc} onChange={e=>setTDesc(e.target.value)}/>
            <input style={{...input,marginTop:10}} placeholder='Learning goal (optional): "interview prep", "exam", "concepts"' value={tGoal} onChange={e=>setTGoal(e.target.value)}/>

            {/* multi-file upload */}
            <div style={{marginTop:14,padding:'12px',border:'1.5px dashed rgba(127,119,221,0.35)',borderRadius:12,background:'#FAF9FF'}}>
              <input ref={fileRef} type="file" multiple accept={ACCEPT} style={{display:'none'}} onChange={pickFiles}/>
              <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                <Upload size={17} color="#7F77DD"/>
                <div style={{flex:1,minWidth:160}}>
                  <b style={{color:'#3C3489',fontSize:'0.85rem'}}>Study Materials</b>
                  <p style={{color:'#8B84B8',fontSize:'0.75rem',margin:'1px 0 0'}}>PDF, DOCX, PPTX, TXT or MD — select up to 10 files at once (15 MB each)</p>
                </div>
                <button type="button" onClick={() => fileRef.current?.click()}
                  style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.5rem 1rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',fontSize:'0.8rem'}}>
                  Choose Files
                </button>
              </div>
              {files.length > 0 && (
                <div style={{marginTop:10,display:'flex',flexDirection:'column',gap:4}}>
                  {files.map((f, i) => (
                    <div key={i} style={{display:'flex',alignItems:'center',gap:8,fontSize:'0.8rem',color:'#4A4185'}}>
                      <FileText size={13} color="#7F77DD"/>
                      <span style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.name}</span>
                      <span style={{color:'#B4ADEC'}}>{(f.size/1024).toFixed(0)} KB</span>
                      <button type="button" onClick={() => setFiles(fs => fs.filter((_,j)=>j!==i))}
                        style={{background:'none',border:'none',color:'#C9C4E8',cursor:'pointer',padding:2}}><Trash2 size={12}/></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label style={{display:'flex',alignItems:'center',gap:8,marginTop:12,cursor:'pointer',fontSize:'0.85rem',color:'#4A4185'}}>
              <input type="checkbox" checked={genNotes} onChange={e=>setGenNotes(e.target.checked)} style={{accentColor:'#7F77DD'}}/>
              <Brain size={15} color="#7F77DD"/> Generate detailed study notes after creating
            </label>

            {creating && step && (
              <p style={{display:'flex',alignItems:'center',gap:8,fontSize:'0.82rem',color:'#6B63A3',marginTop:10}}>
                <Loader2 size={14} className="spin" color="#7F77DD"/>
                {step === 'uploading' ? 'Uploading & indexing files…' : 'AI is writing your study notes… (may take ~1 min)'}
              </p>
            )}

            <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:16}}>
              <button onClick={() => setShowCreate(false)} disabled={creating}
                style={{background:'#F0EFFE',color:'#534AB7',border:'none',borderRadius:10,padding:'0.55rem 1rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif'}}>Cancel</button>
              <button onClick={createTopic} disabled={creating || !tName.trim()}
                style={{background:'linear-gradient(135deg,#7F77DD,#534AB7)',color:'#fff',border:'none',borderRadius:10,padding:'0.55rem 1.2rem',fontWeight:600,cursor:'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6,opacity: tName.trim()?1:0.6}}>
                {creating ? <Loader2 size={14} className="spin"/> : <Plus size={14}/>} {creating ? (step==='notes'?'Generating…':'Creating…') : 'Add Topic'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
