import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { authAPI, phi3API } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { User, Plus, X, CheckCircle, Sparkles, Save, Brain } from 'lucide-react'

const SUGGESTED = [
  'Mathematics','Physics','Chemistry','Biology','Computer Science',
  'History','Economics','Psychology','Philosophy','Literature',
  'Data Science','Machine Learning','Programming','Statistics',
  'Geography','Political Science','Sociology','Accounting','Finance',
]

export default function ProfilePage() {
  const { user, updateUser } = useAuth()
  const [subjects, setSubjects] = useState(user?.focus_subjects || [])
  const [custom, setCustom] = useState('')
  const [validating, setValidating] = useState(false)
  const [saving, setSaving] = useState(false)

  const toggle = (s) => setSubjects(p => p.includes(s) ? p.filter(x=>x!==s) : p.length<8?[...p,s]:p)

  const addCustom = async () => {
    const s = custom.trim()
    if (!s || subjects.includes(s)) { setCustom(''); return }
    if (subjects.length >= 8) { toast.error('Max 8 subjects'); return }
    setValidating(true)
    try {
      const res = await phi3API.validateSubject({ subject: s })
      if (res.data.valid) {
        setSubjects(p => [...p, res.data.normalized || s])
        toast.success(`✅ "${res.data.normalized || s}" added!`)
      } else {
        toast.error(res.data.message || `"${s}" is not a valid subject`)
      }
    } catch {
      if (/^[A-Za-z][A-Za-z\s\-]{1,50}$/.test(s)) {
        setSubjects(p => [...p, s])
        toast.success(`"${s}" added`)
      } else { toast.error('Please enter a valid subject name') }
    } finally { setCustom(''); setValidating(false) }
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await authAPI.updateSubjects({ subjects })
      updateUser(res.data)
      toast.success('✅ Profile updated!')
    } catch { toast.error('Failed to save') }
    finally { setSaving(false) }
  }

  return (
    <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
      <div style={{marginBottom:'1.5rem'}}>
        <h1 style={{fontSize:'1.55rem',fontWeight:700,color:'#1a1440'}}>Profile</h1>
        <p style={{color:'#6B63A3',fontSize:'0.88rem',marginTop:4}}>Manage your focus subjects and account settings</p>
      </div>

      {/* User info card */}
      <div style={{background:'linear-gradient(135deg,#3C3489,#534AB7)',borderRadius:20,padding:'1.5rem',color:'#fff',marginBottom:'1.5rem',display:'flex',alignItems:'center',gap:16}}>
        <div style={{width:56,height:56,borderRadius:'50%',background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'1.5rem',fontWeight:700}}>
          {user?.username?.[0]?.toUpperCase()}
        </div>
        <div>
          <div style={{fontSize:'1.2rem',fontWeight:700}}>{user?.username}</div>
          <div style={{fontSize:'0.82rem',opacity:0.75}}>{user?.email}</div>
          <div style={{display:'flex',gap:12,marginTop:6,fontSize:'0.78rem',opacity:0.85}}>
            <span>Level {user?.level}</span>
            <span>·</span>
            <span>{user?.xp} XP</span>
            <span>·</span>
            <span>{user?.streak}d streak</span>
          </div>
        </div>
      </div>

      {/* Focus subjects */}
      <div style={{background:'#fff',borderRadius:16,padding:'1.5rem',boxShadow:'0 2px 16px rgba(83,74,183,0.10)',border:'1px solid rgba(127,119,221,0.09)',marginBottom:'1.5rem'}}>
        <div style={{fontSize:'0.95rem',fontWeight:600,color:'#1a1440',marginBottom:'1rem',display:'flex',alignItems:'center',gap:8}}>
          <Brain size={16} color="#534AB7"/> Focus Subjects
          <span style={{fontSize:'0.72rem',fontWeight:400,color:'#9D97C8',marginLeft:'auto'}}>{subjects.length}/8 selected</span>
        </div>

        <div style={{fontSize:'0.78rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.04em',marginBottom:8}}>Quick Add</div>
        <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:'1.2rem'}}>
          {SUGGESTED.filter(s=>!subjects.includes(s)).slice(0,12).map(s=>(
            <button key={s} onClick={()=>toggle(s)} style={{padding:'5px 12px',borderRadius:16,border:'1px solid rgba(127,119,221,0.2)',background:'none',color:'#6B63A3',fontSize:'0.78rem',cursor:'pointer',fontFamily:'Sora,sans-serif',transition:'all 0.15s'}}>
              + {s}
            </button>
          ))}
        </div>

        <div style={{fontSize:'0.78rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.04em',marginBottom:8}}>Add Custom Subject</div>
        <div style={{display:'flex',gap:8,marginBottom:'1.2rem'}}>
          <input value={custom} onChange={e=>setCustom(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addCustom()}
            placeholder="Enter any subject (AI validated)..."
            style={{flex:1,padding:'9px 12px',borderRadius:9,border:'1.5px solid rgba(127,119,221,0.2)',fontSize:'0.85rem',fontFamily:'Sora,sans-serif',color:'#1a1440',outline:'none'}}/>
          <button onClick={addCustom} disabled={validating||!custom.trim()} style={{padding:'9px 16px',background:validating||!custom.trim()?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:validating||!custom.trim()?'#9D97C8':'#fff',border:'none',borderRadius:9,cursor:validating||!custom.trim()?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:5,fontSize:'0.82rem',fontWeight:600}}>
            {validating?<div style={{width:13,height:13,border:'2px solid #AFA9EC',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>:<><Sparkles size={13}/> Add</>}
          </button>
        </div>

        {subjects.length > 0 && (
          <>
            <div style={{fontSize:'0.78rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.04em',marginBottom:8}}>Your Subjects</div>
            <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:'1.2rem'}}>
              <AnimatePresence>
                {subjects.map(s=>(
                  <motion.div key={s} initial={{scale:0.8,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.8,opacity:0}}
                    style={{display:'flex',alignItems:'center',gap:6,padding:'5px 12px',background:'linear-gradient(135deg,#EEEDFE,#F0EFFE)',border:'1px solid #AFA9EC',borderRadius:20,fontSize:'0.8rem',fontWeight:600,color:'#534AB7'}}>
                    {s}
                    <button onClick={()=>setSubjects(p=>p.filter(x=>x!==s))} style={{background:'none',border:'none',cursor:'pointer',color:'#9D97C8',padding:0,display:'flex'}}>
                      <X size={12}/>
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </>
        )}

        <button onClick={save} disabled={saving} style={{padding:'10px 24px',background:saving?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:saving?'#9D97C8':'#fff',border:'none',borderRadius:10,fontSize:'0.88rem',fontWeight:600,cursor:saving?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:7}}>
          {saving?'Saving…':<><Save size={14}/> Save Changes</>}
        </button>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </motion.div>
  )
}
