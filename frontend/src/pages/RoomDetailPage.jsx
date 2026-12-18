import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { roomsAPI, topicsAPI } from '../services/api'
import { Plus, Trash2, BookOpen, Target, Loader2, Upload, FileText, Brain, CheckCircle, Circle, Play } from 'lucide-react'
import { PageHeader, EmptyState, Button, Card, Badge, PageSkeleton } from '../components/ui'
import { SubjectArt, subjectPalette, EmptyLearn } from '../components/illustrations'
import toast from 'react-hot-toast'

const input = { width:'100%', padding:'0.65rem 0.9rem', borderRadius:12, border:'1.5px solid var(--border)', fontSize:'0.88rem', fontFamily:'Inter,sans-serif', outline:'none', boxSizing:'border-box', background:'var(--bg)', color:'var(--text)' }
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
  const [step, setStep] = useState('')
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

  if (loading) return <PageSkeleton cards={3}/>
  if (!room) return null

  const subjectName = room.subject || room.name
  const pal = subjectPalette(subjectName)
  const avgMastery = room.topics.length
    ? Math.round(room.topics.reduce((s, t) => s + t.mastery_score, 0) / room.topics.length)
    : 0

  return (
    <div>
      <PageHeader
        icon={BookOpen}
        breadcrumbs={[{ label:'Study Rooms', to:'/rooms' }, { label: subjectName }]}
        title={subjectName}
        subtitle={room.description || 'Your dedicated study space — organize topics, AI notes, materials, and adaptive practice.'}
        illustration={<SubjectArt subject={subjectName} width={96} height={70} className="hidden-sm"/>}
        actions={<Button onClick={() => setShowCreate(true)}><Plus size={16}/> Add Topic</Button>}
      />

      {/* Room stats strip */}
      <div style={{display:'flex',gap:10,marginBottom:'1.25rem',flexWrap:'wrap'}}>
        <Badge tone="lavender">{room.topics.length} topic{room.topics.length !== 1 ? 's' : ''}</Badge>
        <Badge tone={avgMastery >= 75 ? 'success' : 'info'}>Avg mastery {avgMastery}%</Badge>
        {room.topics.filter(t=>t.notes_saved).length > 0 && (
          <Badge tone="teal">{room.topics.filter(t=>t.notes_saved).length} with saved notes</Badge>
        )}
      </div>

      {room.topics.length === 0 ? (
        <EmptyState illustration={<EmptyLearn/>} title="No topics in this study room yet"
          message="Add your first topic — upload study materials and let AI generate detailed study notes, explanations, and practice quizzes."
          action={<Button onClick={() => setShowCreate(true)}><Plus size={15}/> Add Topic</Button>}/>
      ) : (
        <div className="grid-topics">
          {room.topics.map((t) => {
            const ready = t.status === 'ready'
            const mastery = Math.round(t.mastery_score || 0)
            return (
              <article key={t.id} className="lift-card soft-card" role="button" tabIndex={0}
                onClick={() => navigate(`/topics/${t.id}`)}
                onKeyDown={e => e.key === 'Enter' && navigate(`/topics/${t.id}`)}
                style={{ padding:'1.25rem 1.35rem', cursor:'pointer', position:'relative', overflow:'hidden', display:'flex', flexDirection:'column' }}>
                <div style={{position:'absolute',top:0,left:0,right:0,height:4,background: ready ? pal.solidDeep : 'var(--border-strong)'}}/>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginTop:4,gap:8}}>
                  <div style={{minWidth:0}}>
                    <h3 style={{margin:0,color:'var(--text)',fontSize:'1.05rem',fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:700}}>{t.name}</h3>
                    {t.learning_goal && <Badge tone="primary" style={{marginTop:6}}>{t.learning_goal}</Badge>}
                  </div>
                  <button onClick={e => { e.stopPropagation(); removeTopic(t.id, t.name) }} aria-label="Delete topic"
                    style={{background:'none',border:'none',color:'var(--icon-muted)',cursor:'pointer',padding:8,margin:-8}}>
                    <Trash2 size={14}/>
                  </button>
                </div>

                {t.description && <p style={{color:'var(--text-muted)',fontSize:'0.82rem',margin:'8px 0 0',lineHeight:1.5}}>{t.description}</p>}

                <div style={{display:'flex',alignItems:'center',gap:6,marginTop:12,flexWrap:'wrap'}}>
                  <Badge tone={ready ? 'success' : t.status === 'processing' ? 'warning' : 'neutral'}>
                    {ready ? <><CheckCircle size={11}/> Ready</> : t.status === 'processing' ? 'Processing' : <><Circle size={10}/> New</>}
                  </Badge>
                  {t.notes_saved ? (
                    <Badge tone="info"><BookOpen size={11}/> Notes v{t.notes_version}{t.draft_modified ? ' · edited' : ''}</Badge>
                  ) : (
                    <Badge tone="neutral">No saved notes</Badge>
                  )}
                </div>

                <div style={{marginTop:'auto',paddingTop:14}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',fontSize:'0.75rem',marginBottom:6}}>
                    <span style={{color:'var(--text-muted)',display:'inline-flex',alignItems:'center',gap:4}}>
                      <Target size={12} color={pal.deep}/> Mastery
                    </span>
                    <span style={{fontWeight:700,color:'var(--text)'}}>{mastery}% · {t.attempts || 0} attempts</span>
                  </div>
                  <div style={{height:7,background:'var(--surface-alt)',borderRadius:99,overflow:'hidden',marginBottom:14}}>
                    <div style={{width:`${mastery}%`,height:'100%',background: mastery >= 75 ? 'var(--success)' : pal.solidDeep,borderRadius:99,transition:'width 500ms ease'}}/>
                  </div>
                  <div style={{display:'flex',gap:8}}>
                    <Button size="sm" variant="soft" onClick={e => { e.stopPropagation(); navigate(`/topics/${t.id}?tab=notes`) }} style={{flex:1}}>
                      <BookOpen size={13}/> Study Notes
                    </Button>
                    <Button size="sm" onClick={e => { e.stopPropagation(); navigate(`/topics/${t.id}?tab=quiz`) }} style={{flex:1}}>
                      <Play size={13}/> Start Quiz
                    </Button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {showCreate && (
        <div style={{position:'fixed',inset:0,background:'var(--scrim)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:200,padding:'1rem'}}>
          <Card style={{width:560,maxWidth:'100%',maxHeight:'88vh',overflowY:'auto'}}>
            <h3 style={{margin:'0 0 4px',color:'var(--text)',fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:700}}>Add Topic — {subjectName}</h3>
            <p style={{color:'var(--text-muted)',fontSize:'0.82rem',margin:'0 0 16px'}}>Name the topic, attach study materials (up to 10 files), and AI will generate detailed notes.</p>
            <label style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text-muted)',display:'block',marginBottom:6}}>Topic name *</label>
            <input style={{...input,marginBottom:12}} placeholder='e.g. "Dynamic Programming", "Process Synchronization"' value={tName} onChange={e=>setTName(e.target.value)} autoFocus/>
            <label style={{fontSize:'0.8rem',fontWeight:600,color:'var(--text-muted)',display:'block',marginBottom:6}}>Description (optional)</label>
            <textarea style={{...input,minHeight:60,resize:'vertical'}} placeholder='e.g. "Memoization, tabulation, and state transitions"' value={tDesc} onChange={e=>setTDesc(e.target.value)}/>
            <input style={{...input,marginTop:12}} placeholder='Learning goal (optional): "interview prep", "exam", "concepts"' value={tGoal} onChange={e=>setTGoal(e.target.value)}/>

            <div style={{marginTop:16,padding:'14px',border:'1.5px dashed color-mix(in srgb, var(--primary) 40%, transparent)',borderRadius:14,background:'var(--lavender)'}}>
              <input ref={fileRef} type="file" multiple accept={ACCEPT} style={{display:'none'}} onChange={pickFiles}/>
              <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
                <div style={{width:40,height:40,borderRadius:12,background:'var(--surface)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <Upload size={18} color="var(--primary)"/>
                </div>
                <div style={{flex:1,minWidth:160}}>
                  <b style={{color:'var(--text)',fontSize:'0.85rem'}}>Study Materials</b>
                  <p style={{color:'var(--text-muted)',fontSize:'0.75rem',margin:'2px 0 0'}}>PDF, DOCX, PPTX, TXT or MD — up to 10 files (15 MB each)</p>
                </div>
                <Button variant="secondary" onClick={() => fileRef.current?.click()} size="sm">Choose Files</Button>
              </div>
              {files.length > 0 && (
                <div style={{marginTop:12,display:'flex',flexDirection:'column',gap:6}}>
                  {files.map((f, i) => (
                    <div key={i} style={{display:'flex',alignItems:'center',gap:8,fontSize:'0.8rem',color:'var(--text-soft)',background:'var(--surface)',border:'1px solid var(--border)',borderRadius:10,padding:'6px 10px'}}>
                      <FileText size={13} color="var(--primary)"/>
                      <span style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.name}</span>
                      <span style={{color:'var(--icon-muted)',fontSize:'0.72rem'}}>{(f.size/1024).toFixed(0)} KB</span>
                      <button type="button" onClick={() => setFiles(fs => fs.filter((_,j)=>j!==i))} aria-label="Remove file"
                        style={{background:'none',border:'none',color:'var(--icon-muted)',cursor:'pointer',padding:4}}><Trash2 size={12}/></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label style={{display:'flex',alignItems:'center',gap:9,marginTop:14,cursor:'pointer',fontSize:'0.85rem',color:'var(--text)',fontWeight:500}}>
              <input type="checkbox" checked={genNotes} onChange={e=>setGenNotes(e.target.checked)} style={{accentColor:'var(--primary)',width:16,height:16}}/>
              <Brain size={15} color="var(--primary)"/> Generate detailed study notes after creating
            </label>

            {creating && step && (
              <p style={{display:'flex',alignItems:'center',gap:8,fontSize:'0.82rem',color:'var(--text-muted)',marginTop:12}}>
                <Loader2 size={14} className="spin" color="var(--primary)"/>
                {step === 'uploading' ? 'Uploading & indexing files…' : 'AI is writing your study notes… (may take ~1 min)'}
              </p>
            )}

            <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:18}}>
              <Button variant="secondary" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</Button>
              <Button onClick={createTopic} disabled={creating || !tName.trim()}>
                {creating ? <Loader2 size={14} className="spin"/> : <Plus size={14}/>}
                {creating ? (step==='notes'?'Generating…':'Creating…') : 'Add Topic'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
