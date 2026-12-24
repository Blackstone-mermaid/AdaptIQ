/* AdaptIQ mascot — a curious little owl. Flat SVG, theme-aware via currentColor/CSS vars.
   States: waving | thinking | celebrating | encouraging | sleeping | reading */

import { useEffect, useState } from 'react'

const PALETTES = {
  light: { body:'#5B5BD6', belly:'#C9CBE8', wing:'#4A4AC4', beak:'#FFB020', eye:'#1B1F3B', bg:'none' },
  dark:  { body:'#8B8CFF', belly:'#3A4166', wing:'#6E6FFF', beak:'#FFC857', eye:'#0F1224', bg:'none' },
}

export default function Mascot({ state = 'waving', size = 120, className = '' }) {
  const [dark, setDark] = useState(() => document.documentElement.getAttribute('data-theme') === 'dark')
  useEffect(() => {
    const on = () => setDark(document.documentElement.getAttribute('data-theme') === 'dark')
    window.addEventListener('adaptiq-theme-change', on)
    return () => window.removeEventListener('adaptiq-theme-change', on)
  }, [])
  const p = PALETTES[dark ? 'dark' : 'light']
  const cls = [
    'mascot-idle',
    state === 'waving' ? 'mascot-wave' : '',
    state === 'sleeping' ? 'mascot-zzz' : '',
    className,
  ].filter(Boolean).join(' ')

  const eyesOpen = state !== 'sleeping'
  const happy = ['celebrating', 'encouraging', 'waving'].includes(state)

  return (
    <svg className={cls} width={size} height={size} viewBox="0 0 120 120" role="img"
      aria-label={`AdaptIQ mascot — ${state}`} style={{ display:'block', overflow:'visible' }}>
      {/* ground shadow */}
      <ellipse cx="60" cy="110" rx="34" ry="6" fill="var(--border)" opacity="0.7"/>

      {/* body */}
      <ellipse cx="60" cy="66" rx="34" ry="38" fill={p.body}/>
      {/* belly */}
      <ellipse cx="60" cy="76" rx="22" ry="24" fill={p.belly}/>

      {/* ear tufts */}
      <path d="M34 34 L30 18 L46 28 Z" fill={p.body}/>
      <path d="M86 34 L90 18 L74 28 Z" fill={p.body}/>

      {/* wings */}
      <ellipse className="mascot-wing-l" cx="27" cy="70" rx="9" ry="20" fill={p.wing}
        transform="rotate(14 27 70)"/>
      <ellipse className="mascot-wing-r" cx="93" cy="70" rx="9" ry="20" fill={p.wing}
        transform="rotate(-14 93 70)"/>

      {/* eyes */}
      {eyesOpen ? (
        <>
          <circle cx="47" cy="52" r="10" fill="#fff"/>
          <circle cx="73" cy="52" r="10" fill="#fff"/>
          <circle cx={state === 'thinking' ? 50 : 47} cy={state === 'thinking' ? 49 : 52} r="4.5" fill={p.eye}/>
          <circle cx={state === 'thinking' ? 76 : 73} cy={state === 'thinking' ? 49 : 52} r="4.5" fill={p.eye}/>
          <circle cx={state === 'thinking' ? 51.5 : 48.5} cy={state === 'thinking' ? 47.5 : 50.5} r="1.5" fill="#fff"/>
          <circle cx={state === 'thinking' ? 77.5 : 74.5} cy={state === 'thinking' ? 47.5 : 50.5} r="1.5" fill="#fff"/>
        </>
      ) : (
        <>
          <path d="M37 54 Q47 62 57 54" stroke={p.eye} strokeWidth="3.5" fill="none" strokeLinecap="round"/>
          <path d="M63 54 Q73 62 83 54" stroke={p.eye} strokeWidth="3.5" fill="none" strokeLinecap="round"/>
        </>
      )}

      {/* beak */}
      <path d="M60 62 L54 70 L66 70 Z" fill={p.beak}/>

      {/* mouth: smile / flat / open */}
      {state === 'celebrating' ? (
        <path d="M50 82 Q60 92 70 82 Q60 86 50 82 Z" fill={p.beak}/>
      ) : happy ? (
        <path d="M52 80 Q60 86 68 80" stroke={p.eye} strokeWidth="3" fill="none" strokeLinecap="round"/>
      ) : (
        <path d="M54 82 Q60 84 66 82" stroke={p.eye} strokeWidth="3" fill="none" strokeLinecap="round"/>
      )}

      {/* feet */}
      <ellipse cx="48" cy="106" rx="7" ry="4" fill={p.beak}/>
      <ellipse cx="72" cy="106" rx="7" ry="4" fill={p.beak}/>

      {/* state accessories */}
      {state === 'thinking' && (
        <g fill={p.beak}>
          <circle cx="92" cy="30" r="3" opacity="0.9"/>
          <circle cx="100" cy="20" r="4.5" opacity="0.6"/>
          <circle cx="110" cy="8" r="6" opacity="0.35"/>
        </g>
      )}
      {state === 'celebrating' && (
        <g>
          <path d="M22 30 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" fill={p.beak}/>
          <path d="M100 44 l2.4 5.6 5.6 2.4 -5.6 2.4 -2.4 5.6 -2.4 -5.6 -5.6 -2.4 5.6 -2.4 Z" fill="#fff" opacity="0.9"/>
        </g>
      )}
      {state === 'encouraging' && (
        <g>
          <path d="M96 26 Q104 20 108 28" stroke={p.beak} strokeWidth="4" fill="none" strokeLinecap="round"/>
          <path d="M104 34 l4 -4 M108 40 l6 -3" stroke={p.beak} strokeWidth="3" strokeLinecap="round"/>
        </g>
      )}
      {state === 'reading' && (
        <g>
          <path d="M38 88 Q60 98 82 88 L82 98 Q60 106 38 98 Z" fill="#fff" opacity="0.95"/>
          <path d="M60 90 L60 96" stroke={p.body} strokeWidth="2"/>
          <path d="M44 91 l10 2 M44 94 l10 2 M66 91 l10 2 M66 94 l10 2" stroke={p.body} strokeWidth="1.6" opacity="0.5"/>
        </g>
      )}
      {state === 'sleeping' && (
        <g className="mascot-zzz" fill={p.beak} fontFamily="Outfit,sans-serif" fontWeight="700">
          <text x="88" y="34" fontSize="13">z</text>
          <text x="98" y="22" fontSize="16">z</text>
          <text x="110" y="8" fontSize="20">z</text>
        </g>
      )}
    </svg>
  )
}
