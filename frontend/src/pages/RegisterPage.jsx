import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { Brain, Chrome, Github } from 'lucide-react'
import Mascot from '../components/Mascot'

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const { register } = useAuth()
  const navigate = useNavigate()

  const handle = async e => {
    e.preventDefault()
    const username = form.username.trim()
    if (username.length < 3) { toast.error('Username must be at least 3 characters'); return }
    if (!form.email.includes('@')) { toast.error('Please enter a valid email address'); return }
    if (form.password.length < 6) { toast.error('Password min 6 characters'); return }
    setLoading(true)
    try {
      await register(username, form.email.trim(), form.password)
      toast.success('Account created — welcome!')
      navigate('/dashboard')
    } catch (err) {
      const d = err.response?.data?.detail
      const msg = Array.isArray(d) ? d.map(x => x.msg).join(', ') : (d || 'Registration failed')
      toast.error(typeof msg === 'string' ? msg : 'Registration failed')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,var(--surface-alt),var(--bg),var(--surface-alt))', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <Mascot state="waving" size={88} style={{margin:'0 auto 4px'}}/>
          <h1 style={{ fontSize: '1.9rem', fontWeight: 700, color: 'var(--text)' }}>Start learning smarter</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 4 }}>AI-powered adaptive quizzes, just for you</p>
        </div>
        <div style={{ background: 'var(--surface)', borderRadius: 20, padding: '2rem', boxShadow: 'var(--shadow-lift)', border:'1px solid var(--border)' }}>
          <div style={{display:'flex',flexDirection:'column',gap:8,marginBottom:'1.1rem'}}>
            <button type="button" onClick={()=>toast('Social sign-in is coming soon — use email for now')}
              style={{width:'100%',padding:'10px',background:'var(--surface)',border:'1px solid var(--border)',borderRadius:10,fontSize:'0.85rem',fontWeight:600,color:'var(--text)',cursor:'pointer',fontFamily:'Inter,sans-serif',display:'flex',alignItems:'center',justifyContent:'center',gap:8}}>
              <Chrome size={16}/> Continue with Google
            </button>
            <button type="button" onClick={()=>toast('Social sign-in is coming soon — use email for now')}
              style={{width:'100%',padding:'10px',background:'var(--surface)',border:'1px solid var(--border)',borderRadius:10,fontSize:'0.85rem',fontWeight:600,color:'var(--text)',cursor:'pointer',fontFamily:'Inter,sans-serif',display:'flex',alignItems:'center',justifyContent:'center',gap:8}}>
              <Github size={16}/> Continue with GitHub
            </button>
            <div style={{display:'flex',alignItems:'center',gap:10,margin:'0.3rem 0'}}>
              <div style={{flex:1,height:1,background:'var(--border)'}}/>
              <span style={{fontSize:'0.72rem',color:'var(--text-faint)',fontWeight:600}}>OR</span>
              <div style={{flex:1,height:1,background:'var(--border)'}}/>
            </div>
          </div>
          <form onSubmit={handle}>
            {['username','email','password'].map(field => (
              <div key={field} style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>{field.charAt(0).toUpperCase()+field.slice(1)}</label>
                <input type={field === 'email' ? 'email' : field === 'password' ? 'password' : 'text'} required
                  value={form[field]} onChange={e => setForm({...form, [field]: e.target.value})}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Inter, sans-serif', color: 'var(--text)' }}
                  placeholder={field === 'username' ? 'coollearner' : field === 'email' ? 'you@example.com' : '••••••••'} />
              </div>
            ))}
            <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,var(--primary),var(--primary-deep))', color: 'var(--on-primary)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif', marginTop: '0.5rem', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Creating account...' : 'Create Free Account'}
            </button>
          </form>
          <p style={{ textAlign: 'center', marginTop: '1.2rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Already have an account? <Link to="/login" style={{ color: 'var(--primary-deep)', fontWeight: 600, textDecoration: 'none' }}>Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
