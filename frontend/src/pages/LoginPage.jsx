import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { Brain, Eye, EyeOff, Chrome, Github } from 'lucide-react'
import Mascot from '../components/Mascot'

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handle = async e => {
    e.preventDefault()
    setLoading(true)
    try {
      await login(form.email, form.password)
      toast.success('Welcome back!')
      navigate('/dashboard')
    } catch (err) {
      const d = err.response?.data?.detail
      const msg = Array.isArray(d) ? d.map(x => x.msg).join(', ') : (d || 'Login failed')
      toast.error(typeof msg === 'string' ? msg : 'Login failed')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,var(--surface-alt) 0%,var(--bg) 60%,var(--surface-alt) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <Mascot state="waving" size={88} style={{margin:'0 auto 4px'}}/>
          <h1 style={{ fontSize: '1.9rem', fontWeight: 700, color: 'var(--text)' }}>Welcome back</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 4 }}>Continue your learning journey</p>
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
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Email</label>
              <input type="email" required value={form.email} onChange={e => setForm({...form, email: e.target.value})}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Inter, sans-serif', color: 'var(--text)' }}
                placeholder="you@example.com" />
            </div>
            <div style={{ marginBottom: '1.5rem', position: 'relative' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Password</label>
              <input type={show ? 'text' : 'password'} required value={form.password} onChange={e => setForm({...form, password: e.target.value})}
                style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Inter, sans-serif', color: 'var(--text)' }}
                placeholder="••••••••" />
              <button type="button" onClick={() => setShow(!show)} style={{ position: 'absolute', right: 12, top: 32, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-faint)' }}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,var(--primary),var(--primary-deep))', color: 'var(--on-primary)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
          <p style={{ textAlign: 'center', marginTop: '1.2rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            No account? <Link to="/register" style={{ color: 'var(--primary-deep)', fontWeight: 600, textDecoration: 'none' }}>Create one free</Link>
          </p>
        </div>

        <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '0.75rem', color: 'var(--text-faint)' }}>
          Demo: test@test.com / password123
        </p>
      </div>
    </div>
  )
}
