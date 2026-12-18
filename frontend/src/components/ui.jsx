import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Sun, Moon, ChevronRight } from 'lucide-react'
import Mascot from './Mascot'

/* ---------- Theme toggle: sun/moon, persisted, system default ---------- */
export function useTheme() {
  const [theme, setTheme] = useState(() =>
    document.documentElement.getAttribute('data-theme') || 'light')
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    try { localStorage.setItem('adaptiq-theme', next) } catch (e) {}
    window.dispatchEvent(new Event('adaptiq-theme-change'))
  }
  return { theme, toggle }
}

export function ThemeToggle({ size = 17 }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      style={{
        width: 42, height: 42, borderRadius: 14, cursor: 'pointer',
        border: '1px solid var(--border)', background: 'var(--surface)',
        color: 'var(--text-muted)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', flexShrink: 0, boxShadow: 'var(--shadow-card)',
      }}
    >
      <span style={{ display: 'inline-flex', transition: 'transform 250ms ease, opacity 200ms ease' }}>
        {dark ? <Sun size={size}/> : <Moon size={size}/>}
      </span>
    </button>
  )
}

/* ---------- Skeleton placeholder ---------- */
export function Skeleton({ width = '100%', height = 16, radius = 10, style = {} }) {
  return <div className="skeleton" style={{ width, height, borderRadius: radius, ...style }}/>
}
export function SkeletonCard({ lines = 3 }) {
  return (
    <div className="soft-card" style={{ padding:'1.2rem 1.3rem' }}>
      <Skeleton width="40%" height={20} style={{ marginBottom: 14 }}/>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '70%' : '100%'} height={13}
          style={{ marginBottom: 10 }}/>
      ))}
    </div>
  )
}
export function PageSkeleton({ cards = 4 }) {
  return (
    <div>
      <Skeleton height={120} radius={20} style={{ marginBottom: 16 }}/>
      <div className="grid-4" style={{ marginBottom: 18 }}>
        {Array.from({ length: cards }).map((_, i) => <Skeleton key={i} height={116} radius={20}/>)}
      </div>
      <div className="grid-2">
        <Skeleton height={240} radius={20}/>
        <Skeleton height={240} radius={20}/>
      </div>
    </div>
  )
}

/* ---------- Empty state: illustration/mascot + message + action ---------- */
export function EmptyState({ mascot = 'reading', title, message, action, illustration }) {
  return (
    <div className="soft-card" style={{
      padding:'2.5rem 2rem', textAlign:'center',
      display:'flex', flexDirection:'column', alignItems:'center', gap: 10,
    }}>
      {illustration || <Mascot state={mascot} size={110}/>}
      {title && <h3 style={{ margin:0, color:'var(--text)', fontSize:'1.05rem' }}>{title}</h3>}
      {message && <p style={{ margin:0, color:'var(--text-muted)', fontSize:'0.87rem', maxWidth:440 }}>{message}</p>}
      {action && <div style={{ marginTop: 4 }}>{action}</div>}
    </div>
  )
}

/* ---------- Circular progress ring ---------- */
export function ProgressRing({ value = 0, size = 84, stroke = 8, color = 'var(--primary)', track = 'var(--surface-alt)', children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div style={{ position:'relative', width:size, height:size, display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform:'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={track} strokeWidth={stroke}/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct/100)}
          style={{ transition:'stroke-dashoffset 600ms ease' }}/>
      </svg>
      <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center' }}>
        {children}
      </div>
    </div>
  )
}

/* ---------- Pill badge ---------- */
const BADGE_TONES = {
  primary:  { bg:'var(--lavender)', fg:'var(--primary)' },
  lavender: { bg:'var(--lavender)', fg:'var(--primary)' },
  success:  { bg:'var(--success-tint)', fg:'var(--success-deep, var(--secondary-deep))' },
  teal:     { bg:'var(--cyan)', fg:'var(--secondary-deep)' },
  info:     { bg:'var(--info-tint)', fg:'var(--info-deep, #2E6FA8)' },
  warning:  { bg:'var(--warning-tint)', fg:'var(--warning)' },
  error:    { bg:'var(--error-tint)', fg:'var(--error)' },
  pink:     { bg:'var(--pink-tint)', fg:'var(--pink-deep, #A85A82)' },
  neutral:  { bg:'var(--surface-alt)', fg:'var(--text-muted)' },
}
export function Badge({ tone = 'neutral', children, style = {} }) {
  const t = BADGE_TONES[tone] || BADGE_TONES.neutral
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:5,
      fontSize:'0.72rem', fontWeight:650, padding:'4px 10px', borderRadius:999,
      background:t.bg, color:t.fg, whiteSpace:'nowrap', ...style,
    }}>{children}</span>
  )
}

/* ---------- Buttons ---------- */
export function Button({ variant = 'primary', size = 'md', children, style = {}, ...rest }) {
  const sizes = { sm:{padding:'7px 14px',fontSize:'0.8rem'}, md:{padding:'10px 20px',fontSize:'0.88rem'}, lg:{padding:'13px 28px',fontSize:'0.95rem'} }
  const variants = {
    primary: { background:'linear-gradient(135deg,var(--primary),var(--primary-deep))', color:'var(--on-primary)', border:'none', boxShadow:'0 4px 16px color-mix(in srgb, var(--primary) 26%, transparent)' },
    secondary: { background:'var(--surface)', color:'var(--primary)', border:'1.5px solid var(--border-strong)', boxShadow:'none' },
    soft: { background:'var(--lavender)', color:'var(--primary)', border:'none', boxShadow:'none' },
    ghost: { background:'transparent', color:'var(--text-muted)', border:'1px solid transparent', boxShadow:'none' },
    danger: { background:'var(--error-tint)', color:'var(--error)', border:'1px solid var(--error-soft)', boxShadow:'none' },
  }
  return (
    <button {...rest} style={{
      display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
      borderRadius:14, fontWeight:650, cursor: rest.disabled ? 'not-allowed' : 'pointer',
      fontFamily:"'Plus Jakarta Sans',sans-serif", transition:'transform 150ms ease, box-shadow 150ms ease, opacity 150ms ease',
      opacity: rest.disabled ? 0.55 : 1, ...sizes[size], ...variants[variant], ...style,
    }}
      onMouseDown={e=>{ e.currentTarget.style.transform='scale(0.97)' }}
      onMouseUp={e=>{ e.currentTarget.style.transform='scale(1)' }}
      onMouseLeave={e=>{ e.currentTarget.style.transform='scale(1)' }}
    >{children}</button>
  )
}

/* ---------- Card ---------- */
export function Card({ children, hover = false, style = {}, className = '', ...rest }) {
  return (
    <div {...rest} className={`${hover ? 'lift-card ' : ''}soft-card ${className}`.trim()} style={{
      padding:'1.3rem 1.4rem', ...style,
    }}>{children}</div>
  )
}

/* ---------- Page hero header: gradient band + breadcrumbs + title + subtitle + actions ---------- */
export function PageHeader({ title, subtitle, icon: Icon, actions, eyebrow, breadcrumbs, illustration }) {
  return (
    <div className="soft-card" style={{
      padding:'1.3rem 1.5rem', marginBottom:'1.25rem',
      display:'flex', alignItems:'center', justifyContent:'space-between',
      gap:16, flexWrap:'wrap',
      background:'linear-gradient(120deg, var(--lavender) 0%, var(--hero-2) 100%)',
    }}>
      <div style={{ display:'flex', alignItems:'center', gap:14, minWidth:0, flex:1 }}>
        {Icon && (
          <div style={{
            width:48, height:48, borderRadius:16, flexShrink:0, background:'var(--surface)',
            display:'flex', alignItems:'center', justifyContent:'center',
            border:'1px solid var(--border)', color:'var(--primary)', boxShadow:'var(--shadow-card)',
          }}><Icon size={22} color="var(--primary)"/></div>
        )}
        <div style={{ minWidth:0 }}>
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" style={{ display:'flex', alignItems:'center', gap:4, flexWrap:'wrap', marginBottom:4, fontSize:'0.75rem', fontWeight:600, color:'var(--text-muted)' }}>
              {breadcrumbs.map((b, i) => (
                <span key={i} style={{ display:'inline-flex', alignItems:'center', gap:4 }}>
                  {i > 0 && <ChevronRight size={12} color="var(--text-faint)"/>}
                  {b.to ? (
                    <Link to={b.to} style={{ color:'var(--primary)', textDecoration:'none' }}>{b.label}</Link>
                  ) : (
                    <span style={{ color:'var(--text-soft)' }}>{b.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          {eyebrow && <div style={{ fontSize:'0.72rem', fontWeight:700, letterSpacing:'0.06em', textTransform:'uppercase', color:'var(--primary)', marginBottom:2 }}>{eyebrow}</div>}
          <h1 style={{ margin:0, fontSize:'clamp(1.3rem, 2vw, 1.55rem)', fontWeight:800, fontFamily:"'Plus Jakarta Sans',sans-serif", color:'var(--text)' }}>{title}</h1>
          {subtitle && <p style={{ margin:'4px 0 0', fontSize:'0.88rem', color:'var(--text-muted)', lineHeight:1.5 }}>{subtitle}</p>}
        </div>
      </div>
      {(actions || illustration) && (
        <div style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
          {illustration}
          {actions}
        </div>
      )}
    </div>
  )
}

/* ---------- Stat / Metric card ---------- */
const STAT_TONES = {
  primary: { bg:'var(--lavender)', iconBg:'var(--surface)', fg:'var(--primary)', bar:'var(--primary)' },
  purple:  { bg:'var(--lavender)', iconBg:'var(--surface)', fg:'var(--primary)', bar:'var(--primary)' },
  info:    { bg:'var(--info-tint)', iconBg:'var(--surface)', fg:'var(--info-deep, #2E6FA8)', bar:'var(--info)' },
  success: { bg:'var(--success-tint)', iconBg:'var(--surface)', fg:'var(--success-deep, #1E7E5A)', bar:'var(--success)' },
  teal:    { bg:'var(--cyan)', iconBg:'var(--surface)', fg:'var(--secondary-deep)', bar:'var(--secondary)' },
  warning: { bg:'var(--warning-tint)', iconBg:'var(--surface)', fg:'var(--warning)', bar:'var(--peach)' },
  pink:    { bg:'var(--pink-tint)', iconBg:'var(--surface)', fg:'var(--pink-deep, #A85A82)', bar:'var(--pink)' },
  error:   { bg:'var(--error-tint)', iconBg:'var(--surface)', fg:'var(--error)', bar:'var(--error)' },
  neutral: { bg:'var(--surface-alt)', iconBg:'var(--surface)', fg:'var(--text-muted)', bar:'var(--text-muted)' },
}

export function StatCard({ icon: Icon, art, label, value, sub, tone = 'primary', tinted = false, bar, style = {} }) {
  const t = STAT_TONES[tone] || STAT_TONES.primary
  return (
    <Card hover style={{
      display:'flex', flexDirection:'column', gap:8,
      padding:'1.1rem 1.2rem',
      background: 'var(--surface)',
      borderTop: `3px solid ${t.bar}`,
      ...style,
    }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:10 }}>
        <div style={{ minWidth:0 }}>
          <div style={{ fontSize:'0.72rem', fontWeight:600, color:'var(--text-muted)', letterSpacing:'0.03em', textTransform:'uppercase' }}>{label}</div>
          <div className="tabular-nums" style={{ fontSize:'1.5rem', fontWeight:700, color:'var(--text)', fontFamily:"'Plus Jakarta Sans',sans-serif", lineHeight:1.15, marginTop:5 }}>{value}</div>
        </div>
        {art || (Icon && (
          <div style={{
            width:38, height:38, borderRadius:11,
            background: t.bg,
            display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
          }}>
            <Icon size={18} color={t.fg}/>
          </div>
        ))}
      </div>
      {sub && <div style={{ fontSize:'0.76rem', color:'var(--text-muted)', lineHeight:1.4 }}>{sub}</div>}
      {bar != null && (
        <div style={{ height:5, background:'var(--surface-alt)', borderRadius:99, overflow:'hidden', marginTop:'auto' }}>
          <div style={{ width:`${Math.max(0, Math.min(100, bar))}%`, height:'100%', background: t.bar, borderRadius:99, transition:'width 600ms ease' }}/>
        </div>
      )}
    </Card>
  )
}

/* ---------- Difficulty badge ---------- */
export function DifficultyBadge({ level }) {
  const l = (level || 'medium').toLowerCase()
  const tone = l === 'easy' ? 'success' : l === 'hard' ? 'error' : l === 'adaptive' ? 'primary' : 'warning'
  return <Badge tone={tone}>{l === 'adaptive' ? 'Adaptive' : l[0].toUpperCase() + l.slice(1)}</Badge>
}
