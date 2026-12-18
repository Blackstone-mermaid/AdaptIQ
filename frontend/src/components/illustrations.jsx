/* Refined geometric & architectural SaaS illustrations — consistent, minimal, academic. */

export function StudyScene({ width = 220, height = 148, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 220 148" fill="none" aria-hidden="true">
      <rect x="20" y="18" width="144" height="106" rx="14" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <rect x="34" y="34" width="62" height="8" rx="4" fill="#5846B8" opacity="0.85"/>
      <rect x="34" y="50" width="112" height="6" rx="3" fill="var(--border-strong)"/>
      <rect x="34" y="62" width="92" height="6" rx="3" fill="var(--border)"/>
      {/* Mini progress sparkline inside card */}
      <rect x="34" y="80" width="114" height="30" rx="8" fill="var(--lavender)"/>
      <path d="M44 102l18-10 16 5 22-12 18 4 18-11" stroke="#5846B8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="136" cy="78" r="3.5" fill="#18B6B5"/>
      {/* Floating formula badge */}
      <rect x="134" y="10" width="72" height="44" rx="11" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <path d="M148 28h18M157 22v18" stroke="#63B4F6" strokeWidth="2" strokeLinecap="round"/>
      <circle cx="184" cy="31" r="8" fill="var(--info-tint)" stroke="#63B4F6" strokeWidth="1.8"/>
      {/* Floating mastery badge */}
      <rect x="142" y="96" width="66" height="38" rx="11" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <circle cx="159" cy="115" r="8" fill="var(--success-tint)" stroke="#4BBF91" strokeWidth="2"/>
      <path d="M155.5 115l2.5 2.5 4.5-4.5" stroke="#1E7E5A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="173" y="111" width="24" height="8" rx="4" fill="var(--border-strong)"/>
    </svg>
  )
}

export function QuizAssistant({ width = 132, height = 108, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 140 112" fill="none" aria-hidden="true">
      <circle cx="70" cy="56" r="42" fill="var(--lavender)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <circle cx="70" cy="56" r="28" fill="var(--surface)" stroke="#5846B8" strokeWidth="1.8" strokeDasharray="4 4"/>
      <circle cx="70" cy="56" r="14" fill="#5846B8"/>
      <path d="M64 56l4 4 8-8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="34" cy="32" r="5" fill="#63B4F6"/>
      <circle cx="108" cy="34" r="5" fill="#18B6B5"/>
      <circle cx="104" cy="84" r="4" fill="#FFD66B"/>
    </svg>
  )
}

export function AchievementArt({ width = 120, height = 100, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 120 100" fill="none" aria-hidden="true">
      <circle cx="60" cy="46" r="30" fill="var(--sun-tint)" stroke="#E2B43A" strokeWidth="2"/>
      <path d="M60 27l5 11h12l-9.5 7 3.5 11.5L60 49.5l-11 7 3.5-11.5-9.5-7h12z" fill="#5846B8"/>
      <path d="M46 72l14 16 14-16" stroke="#18B6B5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

export function GrowthArt({ width = 128, height = 88, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 128 88" fill="none" aria-hidden="true">
      <rect x="8" y="8" width="112" height="72" rx="12" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <path d="M22 64h84" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M24 58l18-12 16 6 20-18 16-6" stroke="#5846B8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M24 62l18-4 16-8 20 2 16-14" stroke="#18B6B5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="94" cy="28" r="3.5" fill="#5846B8"/>
    </svg>
  )
}

export function ProfileJourneyArt({ width = 148, height = 96, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 148 96" fill="none" aria-hidden="true">
      <path d="M20 72c24-22 44 6 68-20 12-14 24-18 38-14" stroke="#5846B8" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 5"/>
      <circle cx="20" cy="72" r="7" fill="var(--surface)" stroke="#4BBF91" strokeWidth="2.2"/>
      <circle cx="72" cy="58" r="7" fill="var(--surface)" stroke="#63B4F6" strokeWidth="2.2"/>
      <circle cx="126" cy="38" r="9" fill="#5846B8"/>
      <path d="M122 38l3 3 5-5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

export function AiSpark({ width = 44, height = 44, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <rect width="44" height="44" rx="12" fill="var(--lavender)"/>
      <path d="M22 10l2.8 8.2L33 21l-8.2 2.8L22 32l-2.8-8.2L11 21l8.2-2.8z" fill="#5846B8"/>
      <circle cx="33" cy="12" r="2.2" fill="#18B6B5"/>
    </svg>
  )
}

export function EmptyLearn({ width = 132, height = 96, className = '' }) {
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 132 96" fill="none" aria-hidden="true">
      <rect x="24" y="16" width="84" height="64" rx="14" fill="var(--surface-alt)" stroke="var(--border-strong)" strokeWidth="1.5"/>
      <path d="M40 36h52M40 48h36M40 60h24" stroke="#5846B8" strokeWidth="2.4" strokeLinecap="round" opacity="0.75"/>
      <circle cx="96" cy="64" r="12" fill="var(--surface)" stroke="#18B6B5" strokeWidth="2"/>
      <path d="M96 59v10M91 64h10" stroke="#18B6B5" strokeWidth="2" strokeLinecap="round"/>
    </svg>
  )
}

const SUBJECT_ART = {
  math:      { bg: 'var(--subj-math-bg)',    accent: '#63B4F6', deep: 'var(--subj-math-fg)',    solidDeep: '#2E6FA8' },
  cs:        { bg: 'var(--subj-cs-bg)',      accent: '#5846B8', deep: 'var(--subj-cs-fg)',      solidDeep: '#39258C' },
  physics:   { bg: 'var(--subj-physics-bg)', accent: '#FFB38A', deep: 'var(--subj-physics-fg)', solidDeep: '#C56A32' },
  biology:   { bg: 'var(--subj-bio-bg)',     accent: '#4BBF91', deep: 'var(--subj-bio-fg)',     solidDeep: '#1E7E5A' },
  chemistry: { bg: 'var(--subj-chem-bg)',    accent: '#18B6B5', deep: 'var(--subj-chem-fg)',    solidDeep: '#0E7E7D' },
  default:   { bg: 'var(--subj-def-bg)',     accent: '#E98EBC', deep: 'var(--subj-def-fg)',     solidDeep: '#A85A82' },
}

export function subjectKey(name = '') {
  const n = name.toLowerCase()
  if (n.includes('math') || n.includes('stat') || n.includes('algebra') || n.includes('calculus')) return 'math'
  if (n.includes('computer') || n.includes('program') || n.includes('data') || n.includes('algorithm') || n === 'cs' || n.includes('software') || n.includes('machine learning')) return 'cs'
  if (n.includes('physic')) return 'physics'
  if (n.includes('bio') || n.includes('botany') || n.includes('zoolog')) return 'biology'
  if (n.includes('chem')) return 'chemistry'
  return 'default'
}

export function subjectPalette(name) {
  return SUBJECT_ART[subjectKey(name)] || SUBJECT_ART.default
}

export function SubjectArt({ subject = '', width = 52, height = 52, className = 'art-float' }) {
  const key = subjectKey(subject)
  const p = SUBJECT_ART[key]
  return (
    <svg className={className} width={width} height={height} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill={p.bg}/>
      {key === 'math' && (
        <>
          <path d="M21 20h22l-11 12 11 12H21" stroke={p.solidDeep} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        </>
      )}
      {key === 'cs' && (
        <>
          <path d="M24 24l-8 8 8 8M40 24l8 8-8 8M35 21l-6 22" stroke={p.solidDeep} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
        </>
      )}
      {key === 'physics' && (
        <>
          <ellipse cx="32" cy="32" rx="17" ry="7" transform="rotate(30 32 32)" stroke={p.solidDeep} strokeWidth="2"/>
          <ellipse cx="32" cy="32" rx="17" ry="7" transform="rotate(-30 32 32)" stroke={p.accent} strokeWidth="2"/>
          <circle cx="32" cy="32" r="3" fill={p.solidDeep}/>
        </>
      )}
      {key === 'biology' && (
        <>
          <path d="M22 18c8 4 12 10 20 14M42 18c-8 4-12 10-20 14M22 32c8 4 12 10 20 14M42 32c-8 4-12 10-20 14" stroke={p.solidDeep} strokeWidth="2.2" strokeLinecap="round"/>
        </>
      )}
      {key === 'chemistry' && (
        <>
          <path d="M27 18h10M29 18v10l-8 14a4 4 0 003.5 6h15a4 4 0 003.5-6l-8-14V18" stroke={p.solidDeep} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M24 39h16" stroke={p.accent} strokeWidth="2" strokeLinecap="round"/>
        </>
      )}
      {key === 'default' && (
        <>
          <rect x="20" y="18" width="24" height="28" rx="4" stroke={p.solidDeep} strokeWidth="2.2"/>
          <path d="M26 26h12M26 33h12M26 40h8" stroke={p.accent} strokeWidth="2" strokeLinecap="round"/>
        </>
      )}
    </svg>
  )
}

export function FlameMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <rect width="38" height="38" rx="11" fill="var(--warning-tint)"/>
      <path d="M19 9c1.5 4-1.5 6-1.5 9 3-1.5 6-.5 6 4.5a5.5 5.5 0 11-11 0c0-4.5 3-6 4.5-10.5.8 2 1.2 2.5 2-3z" fill="#C56A32"/>
      <circle cx="19" cy="23.5" r="2.2" fill="#FFD66B"/>
    </svg>
  )
}

export function TargetMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <rect width="38" height="38" rx="11" fill="var(--info-tint)"/>
      <circle cx="19" cy="19" r="9" stroke="#2E6FA8" strokeWidth="2"/>
      <circle cx="19" cy="19" r="5" stroke="#63B4F6" strokeWidth="2"/>
      <circle cx="19" cy="19" r="2" fill="#2E6FA8"/>
    </svg>
  )
}

export function TrophyMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <rect width="38" height="38" rx="11" fill="var(--lavender)"/>
      <path d="M13 12h12v6a6 6 0 01-12 0v-6z" fill="#5846B8"/>
      <path d="M13 14h-3a3 3 0 003 4M25 14h3a3 3 0 01-3 4" stroke="#5846B8" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M16 24h6v3h-6z" fill="#39258C"/>
    </svg>
  )
}

export function BadgeMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <rect width="38" height="38" rx="11" fill="var(--success-tint)"/>
      <circle cx="19" cy="18" r="8" stroke="#1E7E5A" strokeWidth="2"/>
      <path d="M15.5 18l2.5 2.5 4.5-4.5" stroke="#1E7E5A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}
