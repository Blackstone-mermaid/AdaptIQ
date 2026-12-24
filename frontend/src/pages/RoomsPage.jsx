import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { roomsAPI, authAPI, phi3API } from '../services/api'
import { BookOpen, Plus, Trash2, ChevronRight, Loader2, Clock, Sparkles } from 'lucide-react'
import { PageHeader, EmptyState, Button, Card, PageSkeleton, Badge } from '../components/ui'
import { SubjectArt, subjectPalette, EmptyLearn } from '../components/illustrations'
import toast from 'react-hot-toast'

const input = {
  width:'100%', padding:'0.68rem 0.9rem', borderRadius:11,
  border:'1.5px solid var(--border)', fontSize:'0.88rem',
  fontFamily:'Source Sans 3,sans-serif', outline:'none', boxSizing:'border-box',
  background:'var(--bg)', color:'var(--text)',
}

export default function RoomsPage() {
  const navigate = useNavigate()
  const { user, refreshUser, syncSubjects } = useAuth()
  const [params] = useSearchParams()
  const q = (params.get('q') || '').trim().toLowerCase()
  const createPreselect = params.get('create') || ''

  const [rooms, setRooms] = useState([])
  const [subjects, setSubjects] = useState(() => user?.focus_subjects || [])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [subject, setSubject] = useState('')
  const [newSubjectName, setNewSubjectName] = useState('')
  const [addingSubject, setAddingSubject] = useState(false)
  const [desc, setDesc] = useState('')
  const [creating, setCreating] = useState(false)

  const loadAll = async () => {
    try {
      const [rRes, sRes] = await Promise.all([
        roomsAPI.list(),
        authAPI.getSubjects().catch(() => ({ data: { subjects: user?.focus_subjects || [] } })),
      ])
      setRooms(rRes.data.rooms || [])
      const serverSubjects = sRes.data?.subjects || []
      setSubjects(serverSubjects)
      await refreshUser()
    } catch {
      toast.error('Failed to load study rooms')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Keep local subjects normalized with AuthContext user.focus_subjects
  useEffect(() => {
    if (user?.focus_subjects) {
      setSubjects(user.focus_subjects)
    }
  }, [user?.focus_subjects])

  // Open modal automatically if navigated via ?create=Subject
  useEffect(() => {
    if (createPreselect && !loading) {
      setSubject(createPreselect)
      setShowCreate(true)
    }
  }, [createPreselect, loading])

  const create = async (chosenSubject) => {
    const targetSubj = (chosenSubject || subject).trim()
    if (!targetSubj) return toast.error('Select a subject')
    setCreating(true)
    try {
      await roomsAPI.create({ subject: targetSubj, description: desc.trim() || null })
      toast.success(`Study room created for ${targetSubj}`)
      setShowCreate(false); setSubject(''); setDesc('')
      loadAll()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Failed to create room')
    } finally { setCreating(false) }
  }

  const addNewSubjectInline = async () => {
    const raw = newSubjectName.trim()
    if (!raw) return
    if (subjects.length >= 8) { toast.error('Maximum 8 focus subjects allowed'); return }
    setAddingSubject(true)
    try {
      let normalized = raw
      try {
        const res = await phi3API.validateSubject({ subject: raw })
        if (!res.data.valid) {
          toast.error(res.data.message || `"${raw}" is not a valid academic subject`)
          setAddingSubject(false)
          return
        }
        normalized = res.data.normalized || raw
      } catch {
        // Fallback if AI validator is offline
      }
      if (!subjects.some(s => s.toLowerCase() === normalized.toLowerCase())) {
        const nextList = [...subjects, normalized]
        const updatedUser = await syncSubjects(nextList)
        setSubjects(updatedUser.focus_subjects || nextList)
        toast.success(`"${normalized}" added to your subjects`)
      }
      setSubject(normalized)
      setNewSubjectName('')
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Could not add subject')
    } finally {
      setAddingSubject(false)
    }
  }

  const remove = async (id, roomName) => {
    if (!window.confirm(`Delete "${roomName}" and all its topics?`)) return
    try {
      await roomsAPI.remove(id)
      toast.success('Room deleted')
      loadAll()
    } catch { toast.error('Delete failed') }
  }

  const ownedSubjects = new Set(rooms.map(r => (r.subject || r.name).toLowerCase()))
  const availableSubjects = subjects.filter(s => !ownedSubjects.has(s.toLowerCase()))

  let lastCtx = null
  try {
    const raw = localStorage.getItem('adaptIQ:lastContext')
    if (raw) { const c = JSON.parse(raw); if (c && Date.now() - (c.at || 0) < 14 * 864e5) lastCtx = c }
  } catch {}

  const filteredRooms = rooms.filter(r => !q || `${r.subject || ''} ${r.name || ''} ${r.description || ''}`.toLowerCase().includes(q))

  if (loading) return <PageSkeleton cards={4}/>

  return (
    <div>
      <PageHeader
        icon={BookOpen}
        title="My Study Rooms"
        subtitle="Dedicated workspaces for each subject — organize topics, study documents, AI notes, and practice assessments."
        actions={
          <Button onClick={() => { setSubject(availableSubjects[0] || ''); setShowCreate(true) }}>
            <Plus size={16}/> Create Study Room
          </Button>
        }
      />

      {/* Available Subjects Without Rooms Yet — Instant Room Creation */}
      {availableSubjects.length > 0 && (
        <Card style={{ marginBottom:'1.25rem', padding:'0.95rem 1.2rem', background:'var(--lavender)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
            <div style={{ fontSize:'0.83rem', color:'var(--text-soft)', fontWeight:550 }}>
              <strong style={{ color:'var(--primary)' }}>{availableSubjects.length} focus subject{availableSubjects.length > 1 ? 's' : ''}</strong> ready for a study room:
            </div>
            <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
              {availableSubjects.map(s => (
                <button key={s} onClick={() => create(s)} disabled={creating}
                  style={{
                    display:'inline-flex', alignItems:'center', gap:6,
                    padding:'5px 12px', borderRadius:999,
                    border:'1px solid var(--border-strong)', background:'var(--surface)',
                    color:'var(--primary)', fontSize:'0.78rem', fontWeight:650, cursor:'pointer',
                  }}>
                  <Plus size={12}/> Create {s} Room
                </button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {rooms.length === 0 && !showCreate ? (
        <EmptyState illustration={<EmptyLearn/>} title="No study rooms yet"
          message={availableSubjects.length > 0
            ? 'Pick one of your subjects above or click Create Study Room to launch your first workspace.'
            : 'Add a subject and create your first dedicated study room.'}
          action={<Button onClick={() => setShowCreate(true)}><Plus size={15}/> Create your first room</Button>}/>
      ) : filteredRooms.length === 0 ? (
        <EmptyState illustration={<EmptyLearn/>} title="No matching study rooms"
          message={`No rooms matched "${params.get('q')}". Try another keyword or view all rooms.`}
          action={<Button variant="secondary" onClick={() => navigate('/rooms')}>Show all rooms</Button>}/>
      ) : (
        <div className="grid-rooms">
          {filteredRooms.map((r) => {
            const pal = subjectPalette(r.subject || r.name)
            const mastery = Math.round(r.room_mastery || 0)
            const isRecent = lastCtx && lastCtx.roomId === r.id
            const lastActivity = isRecent
              ? `Last studied: ${lastCtx.topicName}`
              : r.created_at
                ? `Created ${new Date(r.created_at).toLocaleDateString()}`
                : 'Ready to explore'
            return (
              <article key={r.id} className="lift-card soft-card" role="button" tabIndex={0}
                onClick={() => navigate(`/rooms/${r.id}`)}
                onKeyDown={e => e.key === 'Enter' && navigate(`/rooms/${r.id}`)}
                style={{
                  padding:'1.3rem 1.4rem', cursor:'pointer', display:'flex', flexDirection:'column',
                  borderTop:`3px solid ${pal.solidDeep}`,
                }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                  <SubjectArt subject={r.subject || r.name} width={50} height={50}/>
                  <button onClick={e => { e.stopPropagation(); remove(r.id, r.subject || r.name) }} aria-label="Delete room"
                    style={{ background:'var(--bg)', border:'1px solid var(--border)', color:'var(--text-muted)', cursor:'pointer', padding:7, borderRadius:10 }}>
                    <Trash2 size={14}/>
                  </button>
                </div>
                <h3 style={{ margin:'0.95rem 0 4px', color:'var(--text)', fontSize:'1.12rem' }}>{r.subject || r.name}</h3>
                <p style={{ margin:'0 0 10px', color:'var(--text-muted)', fontSize:'0.82rem', lineHeight:1.45 }}>
                  {r.topic_count} topic{r.topic_count !== 1 ? 's' : ''}
                  {r.description ? ` · ${r.description}` : ''}
                </p>
                <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:'0.75rem', color:'var(--text-muted)', marginBottom:14 }}>
                  <Clock size={12} color={pal.deep}/>
                  <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{lastActivity}</span>
                </div>
                <div style={{ marginTop:'auto' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.76rem', fontWeight:650, marginBottom:6 }}>
                    <span style={{ color: pal.deep }}>Subject mastery</span>
                    <span className="tabular-nums" style={{ color:'var(--text)' }}>{mastery}%</span>
                  </div>
                  <div style={{ height:6, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden', marginBottom:14 }}>
                    <div style={{ width:`${Math.min(100, mastery)}%`, height:'100%', background: pal.solidDeep, borderRadius:99, transition:'width 500ms ease' }}/>
                  </div>
                  <Button size="sm" variant="soft" onClick={(e) => { e.stopPropagation(); navigate(`/rooms/${r.id}`) }}>
                    Enter Study Room <ChevronRight size={14}/>
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {showCreate && (
        <div style={{ position:'fixed', inset:0, background:'var(--scrim)', backdropFilter:'blur(4px)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:200, padding:'1rem' }}>
          <Card style={{ width:480, maxWidth:'100%' }}>
            <h3 style={{ margin:'0 0 6px', color:'var(--text)', fontSize:'1.12rem' }}>Create Study Room</h3>
            <p style={{ margin:'0 0 16px', fontSize:'0.82rem', color:'var(--text-muted)' }}>
              Choose one of your focus subjects or add a new subject right here.
            </p>

            {availableSubjects.length > 0 && (
              <div style={{ marginBottom:14 }}>
                <label style={{ fontSize:'0.78rem', fontWeight:650, color:'var(--text-muted)', display:'block', marginBottom:6 }}>Select Subject</label>
                <select value={subject} onChange={e=>setSubject(e.target.value)} style={input}>
                  <option value="">Select a subject…</option>
                  {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            )}

            <div style={{ marginBottom:14, padding:'11px 12px', borderRadius:12, background:'var(--bg)', border:'1px solid var(--border)' }}>
              <label style={{ fontSize:'0.75rem', fontWeight:650, color:'var(--text-muted)', display:'block', marginBottom:6 }}>
                Or add a new subject ({subjects.length}/8)
              </label>
              <div style={{ display:'flex', gap:8 }}>
                <input
                  value={newSubjectName}
                  onChange={e => setNewSubjectName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addNewSubjectInline())}
                  placeholder="e.g. Linear Algebra, Macroeconomics…"
                  style={{ ...input, background:'var(--surface)' }}
                />
                <Button size="sm" variant="soft" onClick={addNewSubjectInline} disabled={addingSubject || !newSubjectName.trim()}>
                  {addingSubject ? <Loader2 size={13} className="spin"/> : <Sparkles size={13}/>} Add
                </Button>
              </div>
            </div>

            <label style={{ fontSize:'0.78rem', fontWeight:650, color:'var(--text-muted)', display:'block', marginBottom:6 }}>Description (optional)</label>
            <textarea style={{ ...input, minHeight:76, resize:'vertical' }} placeholder="Course goals or syllabus notes…" value={desc} onChange={e=>setDesc(e.target.value)}/>
            <div style={{ display:'flex', gap:10, justifyContent:'flex-end', marginTop:18 }}>
              <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={() => create()} disabled={creating || !subject}>
                {creating && <Loader2 size={14} className="spin"/>} Create Room
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
