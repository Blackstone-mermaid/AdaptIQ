import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { Brain, Eye, EyeOff } from 'lucide-react'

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
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#EEEDFE 0%,#F5F4FE 60%,#F0EFFE 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ width: 56, height: 56, background: 'linear-gradient(135deg,#7F77DD,#534AB7)', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
            <Brain size={28} color="#fff" />
          </div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: '#1a1440' }}>Welcome back</h1>
          <p style={{ color: '#6B63A3', fontSize: '0.88rem', marginTop: 4 }}>Continue your learning journey</p>
        </div>

        <div style={{ background: '#fff', borderRadius: 20, padding: '2rem', boxShadow: '0 4px 24px rgba(83,74,183,0.12)' }}>
          <form onSubmit={handle}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#6B63A3', marginBottom: 6 }}>Email</label>
              <input type="email" required value={form.email} onChange={e => setForm({...form, email: e.target.value})}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid rgba(127,119,221,0.2)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Sora, sans-serif', color: '#1a1440' }}
                placeholder="you@example.com" />
            </div>
            <div style={{ marginBottom: '1.5rem', position: 'relative' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#6B63A3', marginBottom: 6 }}>Password</label>
              <input type={show ? 'text' : 'password'} required value={form.password} onChange={e => setForm({...form, password: e.target.value})}
                style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 10, border: '1.5px solid rgba(127,119,221,0.2)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Sora, sans-serif', color: '#1a1440' }}
                placeholder="••••••••" />
              <button type="button" onClick={() => setShow(!show)} style={{ position: 'absolute', right: 12, top: 32, background: 'none', border: 'none', cursor: 'pointer', color: '#9D97C8' }}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,#7F77DD,#534AB7)', color: '#fff', border: 'none', borderRadius: 10, fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Sora, sans-serif', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
          <p style={{ textAlign: 'center', marginTop: '1.2rem', fontSize: '0.82rem', color: '#6B63A3' }}>
            No account? <Link to="/register" style={{ color: '#534AB7', fontWeight: 600, textDecoration: 'none' }}>Create one free</Link>
          </p>
        </div>

        <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '0.75rem', color: '#9D97C8' }}>
          Demo: test@test.com / password123
        </p>
      </div>
    </div>
  )
}
