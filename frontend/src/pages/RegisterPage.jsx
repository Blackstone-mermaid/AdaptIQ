import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import Mascot from '../components/Mascot'

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm_password: '' })
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const { register } = useAuth()
  const navigate = useNavigate()

  const validatePassword = (pwd) => {
    if (pwd.length < 8) return 'Password must be at least 8 characters'
    if (pwd.length > 128) return 'Password must be at most 128 characters'
    const hasUpper = /[A-Z]/.test(pwd)
    const hasLower = /[a-z]/.test(pwd)
    const hasDigit = /\d/.test(pwd)
    const hasSpecial = /[!@#$%^&*()_+\-=\[\]{}|;:,.<>?`~]/.test(pwd)
    if (!hasUpper) return 'Password must contain at least one uppercase letter'
    if (!hasLower) return 'Password must contain at least one lowercase letter'
    if (!hasDigit) return 'Password must contain at least one number'
    if (!hasSpecial) return 'Password must contain at least one special character'
    return null
  }

  const handle = async e => {
    e.preventDefault()
    const username = form.username.trim()
    if (username.length < 3) { toast.error('Username must be at least 3 characters'); return }
    if (!form.email.includes('@')) { toast.error('Please enter a valid email address'); return }
    
    const passwordError = validatePassword(form.password)
    if (passwordError) { toast.error(passwordError); return }
    
    if (form.password !== form.confirm_password) { toast.error('Passwords do not match'); return }
    
    setLoading(true)
    try {
      await register(username, form.email.trim(), form.password, form.confirm_password)
      toast.success('Account created — welcome!')
      navigate('/dashboard')
    } catch (err) {
      const d = err.response?.data?.detail
      const msg = Array.isArray(d)
        ? d.map(x => x.msg).join(', ')
        : (typeof d === 'object' && d ? (d.error?.message || d.message) : d)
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
          <form onSubmit={handle}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Username</label>
              <input type="text" required
                value={form.username} onChange={e => setForm({...form, username: e.target.value})}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Source Sans 3, sans-serif', color: 'var(--text)' }}
                placeholder="coollearner" />
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Email</label>
              <input type="email" required
                value={form.email} onChange={e => setForm({...form, email: e.target.value})}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Source Sans 3, sans-serif', color: 'var(--text)' }}
                placeholder="you@example.com" />
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Password</label>
              <div style={{ position: 'relative' }}>
                <input type={showPassword ? 'text' : 'password'} required
                  value={form.password} onChange={e => setForm({...form, password: e.target.value})}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Source Sans 3, sans-serif', color: 'var(--text)' }}
                  placeholder="••••••••" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: 4 }}>
                8+ chars, uppercase, lowercase, number, special
              </div>
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Confirm Password</label>
              <div style={{ position: 'relative' }}>
                <input type={showConfirmPassword ? 'text' : 'password'} required
                  value={form.confirm_password} onChange={e => setForm({...form, confirm_password: e.target.value})}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1.5px solid color-mix(in srgb, var(--primary) 20%, transparent)', fontSize: '0.88rem', outline: 'none', fontFamily: 'Source Sans 3, sans-serif', color: 'var(--text)' }}
                  placeholder="••••••••" />
                <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  {showConfirmPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading} style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,var(--primary),var(--primary-deep))', color: 'var(--on-primary)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Source Sans 3, sans-serif', marginTop: '0.5rem', opacity: loading ? 0.7 : 1 }}>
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
