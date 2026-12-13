import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { Brain } from 'lucide-react'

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
      toast.success('Account created! Welcome 🎉')
      navigate('/dashboard')
    } catch (err) {
      const d = err.response?.data?.detail
      const msg = Array.isArray(d) ? d.map(x => x.msg).join(', ') : (d || 'Registration failed')
      toast.error(typeof msg === 'string' ? msg : 'Registration failed')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#EEEDFE,#F5F4FE,#F0EFFE)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ width: 56, height: 56, background: 'linear-gradient(135deg,#7F77DD,#534AB7)', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
            <Brain size={28} color="#fff" />
          </div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: '#1a1440' }}>Start learning smarter</h1>
          <p style={{ color: '#6B63A3', fontSize: '0.88rem', marginTop: 4 }}>AI-powered adaptive quizzes, just for you</p>
        </div>
        <div style={{ background: '#fff', borderRadius: 20, padding: '2rem', boxShadow: '0 4px 24px rgba(83,74,183,0.12)' }}>
          <form onSubmit={handle}>
            {['username','email','password'].map(field => (
              <div key={field} style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#6B63A3', marginBottom: 6 }}>{field.charAt(0).toUpperCase()+field.slice(1)}</label>
                <input type={field === 'email' ? 'email' : field === 'password' ? 'password' : 'text'} required
                  value={form[field]} onChange={e => setForm({...form, [field]: e.target.value})}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid rgba(127,119,221,0.2)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Sora, sans-serif', color: '#1a1440' }}
                  placeholder={field === 'username' ? 'coollearner' : field === 'email' ? 'you@example.com' : '••••••••'} />
              </div>
            ))}
            <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,#7F77DD,#534AB7)', color: '#fff', border: 'none', borderRadius: 10, fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Sora, sans-serif', marginTop: '0.5rem', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Creating account...' : 'Create Free Account'}
            </button>
          </form>
          <p style={{ textAlign: 'center', marginTop: '1.2rem', fontSize: '0.82rem', color: '#6B63A3' }}>
            Already have an account? <Link to="/login" style={{ color: '#534AB7', fontWeight: 600, textDecoration: 'none' }}>Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
