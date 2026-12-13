import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { authAPI, phi3API } from '../services/api'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { Brain, Plus, X, CheckCircle, AlertCircle, Sparkles } from 'lucide-react'

const SUGGESTED = [
  'Mathematics','Physics','Chemistry','Biology','Computer Science',
  'History','Economics','Psychology','Philosophy','Literature',
  'Data Science','Machine Learning','Programming','Statistics','Geography',
]

export default function OnboardingPage() {
  const { updateUser } = useAuth()
  const navigate = useNavigate()
  const [selected, setSelected] = useState([])
  const [custom, setCustom] = useState('')
  const [validating, setValidating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [validationStates, setValidationStates] = useState({}) // {subject: 'valid'|'invalid'|'checking'}

  const toggle = (s) => {
    setSelected(prev => prev.includes(s) ? prev.filter(x => x !== s) : prev.length < 8 ? [...prev, s] : prev)
  }

  const addCustom = async () => {
    const s = custom.trim()
    if (!s || selected.includes(s)) { setCustom(''); return }
    if (selected.length >= 8) { toast.error('Max 8 subjects'); return }

    // Validate with AI
    setValidating(true)
    setValidationStates(v => ({...v, [s]: 'checking'}))
    try {
      const res = await phi3API.validateSubject({ subject: s })
      if (res.data.valid) {
        const normalized = res.data.normalized || s
        setSelected(prev => [...prev, normalized])
        setValidationStates(v => ({...v, [normalized]: 'valid'}))
        toast.success(`✅ "${normalized}" added!`)
      } else {
        setValidationStates(v => ({...v, [s]: 'invalid'}))
        toast.error(res.data.message || `"${s}" is not a valid subject`)
        setTimeout(() => setValidationStates(v => { const n={...v}; delete n[s]; return n }), 3000)
      }
    } catch {
      // If AI unavailable, accept with basic check
      if (/^[A-Za-z][A-Za-z\s\-]{1,50}$/.test(s)) {
        setSelected(prev => [...prev, s])
        toast.success(`"${s}" added`)
      } else {
        toast.error('Please enter a valid subject name')
      }
    } finally {
      setCustom(''); setValidating(false)
    }
  }

  const save = async () => {
    if (selected.length < 1) { toast.error('Please select at least 1 subject'); return }
    setSaving(true)
    try {
      const res = await authAPI.completeOnboarding({ subjects: selected })
      updateUser(res.data)
      toast.success('🎉 Let\'s start learning!')
      navigate('/dashboard')
    } catch { toast.error('Failed to save') }
    finally { setSaving(false) }
  }

  return (
    <div style={{minHeight:'100vh',background:'linear-gradient(135deg,#EEEDFE,#F5F4FE,#F0EFFE)',display:'flex',alignItems:'center',justifyContent:'center',padding:'1.5rem'}}>
      <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} style={{width:'100%',maxWidth:600}}>
        {/* Header */}
        <div style={{textAlign:'center',marginBottom:'2rem'}}>
          <div style={{width:60,height:60,background:'linear-gradient(135deg,#7F77DD,#534AB7)',borderRadius:18,display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 1rem'}}>
            <Brain size={30} color="#fff"/>
          </div>
          <h1 style={{fontSize:'1.7rem',fontWeight:700,color:'#1a1440'}}>What do you want to learn?</h1>
          <p style={{color:'#6B63A3',fontSize:'0.9rem',marginTop:6}}>Pick up to 5 subjects to focus on. You can always add more later.</p>
        </div>

        <div style={{background:'#fff',borderRadius:20,padding:'1.8rem',boxShadow:'0 4px 24px rgba(83,74,183,0.12)'}}>
          {/* Suggested subjects */}
          <div style={{fontSize:'0.8rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:10}}>Suggested Subjects</div>
          <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:'1.5rem'}}>
            {SUGGESTED.map(s => (
              <button key={s} onClick={()=>toggle(s)} style={{padding:'6px 14px',borderRadius:20,border:`1.5px solid ${selected.includes(s)?'#534AB7':'rgba(127,119,221,0.2)'}`,background:selected.includes(s)?'#EEEDFE':'none',color:selected.includes(s)?'#534AB7':'#6B63A3',fontSize:'0.82rem',fontWeight:selected.includes(s)?600:400,cursor:'pointer',fontFamily:'Sora,sans-serif',transition:'all 0.15s',display:'flex',alignItems:'center',gap:5}}>
                {selected.includes(s) && <CheckCircle size={12}/>}
                {s}
              </button>
            ))}
          </div>

          {/* Custom subject input */}
          <div style={{fontSize:'0.8rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}}>Add Any Subject</div>
          <div style={{display:'flex',gap:8,marginBottom:'1.5rem'}}>
            <input value={custom} onChange={e=>setCustom(e.target.value)}
              onKeyDown={e=>e.key==='Enter'&&addCustom()}
              placeholder="e.g. Quantum Physics, Jazz Theory, Legal Studies..."
              style={{flex:1,padding:'9px 14px',borderRadius:10,border:'1.5px solid rgba(127,119,221,0.2)',fontSize:'0.85rem',fontFamily:'Sora,sans-serif',color:'#1a1440',outline:'none'}}/>
            <button onClick={addCustom} disabled={validating||!custom.trim()} style={{padding:'9px 16px',background:validating||!custom.trim()?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:validating||!custom.trim()?'#9D97C8':'#fff',border:'none',borderRadius:10,cursor:validating||!custom.trim()?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',display:'flex',alignItems:'center',gap:6,fontSize:'0.85rem',fontWeight:600}}>
              {validating?<div style={{width:14,height:14,border:'2px solid rgba(255,255,255,0.3)',borderTopColor:'#7F77DD',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>:<><Sparkles size={14}/> Add</>}
            </button>
          </div>

          {/* Selected subjects */}
          {selected.length > 0 && (
            <div style={{marginBottom:'1.5rem'}}>
              <div style={{fontSize:'0.8rem',fontWeight:600,color:'#9D97C8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:8}}>Selected ({selected.length}/8)</div>
              <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                <AnimatePresence>
                  {selected.map(s => (
                    <motion.div key={s} initial={{scale:0.8,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.8,opacity:0}}
                      style={{display:'flex',alignItems:'center',gap:6,padding:'5px 12px',background:'linear-gradient(135deg,#EEEDFE,#F0EFFE)',border:'1px solid #AFA9EC',borderRadius:20,fontSize:'0.8rem',fontWeight:600,color:'#534AB7'}}>
                      {s}
                      <button onClick={()=>setSelected(p=>p.filter(x=>x!==s))} style={{background:'none',border:'none',cursor:'pointer',color:'#9D97C8',padding:0,display:'flex'}}>
                        <X size={12}/>
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}

          <button onClick={save} disabled={saving||selected.length<1} style={{width:'100%',padding:'12px',background:selected.length<1?'#EEEDFE':'linear-gradient(135deg,#7F77DD,#534AB7)',color:selected.length<1?'#9D97C8':'#fff',border:'none',borderRadius:10,fontSize:'0.95rem',fontWeight:600,cursor:selected.length<1?'not-allowed':'pointer',fontFamily:'Sora,sans-serif',transition:'all 0.2s'}}>
            {saving?'Saving...':'Start Learning →'}
          </button>
        </div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </motion.div>
    </div>
  )
}
