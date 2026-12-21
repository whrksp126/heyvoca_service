// 톱니 원형 — 바깥/안쪽 반지름을 번갈아 찍은 다각형
function serrated(cx, cy, rOut, rIn, teeth) {
  const pts = []
  for (let i = 0; i < teeth * 2; i += 1) {
    const r = i % 2 === 0 ? rOut : rIn
    const a = (Math.PI * i) / teeth - Math.PI / 2
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`)
  }
  return pts.join(' ')
}
const OUT = serrated(50, 50, 48, 43, 16)

const TONE = {
  red: { fill: 'var(--c-E5604F,#E5604F)', ring: 'var(--c-FFE9E4,#FFE9E4)', text: 'var(--c-FFFFFF,#FFFFFF)', edge: 'var(--c-BE402F,#BE402F)' },
  good: { fill: 'var(--c-4FBF8B,#4FBF8B)', ring: 'var(--c-E3F8EE,#E3F8EE)', text: 'var(--c-FFFFFF,#FFFFFF)', edge: 'var(--c-2F9C6A,#2F9C6A)' },
  pink: { fill: 'var(--c-FF88DC,#FF88DC)', ring: 'var(--c-FFE3F5,#FFE3F5)', text: 'var(--c-FFFFFF,#FFFFFF)', edge: 'var(--c-C23F98,#C23F98)' },
}

/** 채점 도장 — 톱니 원형 + 가운데 'Lv.N' 또는 문구. 살짝 기울어진 고무 도장. */
export default function StampBadge({ level, label, sub, tone = 'red', size = 88, className = '' }) {
  const t = TONE[tone] || TONE.red
  return (
    <div className={`inline-block -rotate-12 select-none ${className}`}>
      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={label || `Lv.${level}`}>
        <polygon points={OUT} fill={t.fill} stroke={t.edge} strokeWidth="2" strokeLinejoin="round" />
        <circle cx="50" cy="50" r="35" fill="none" stroke={t.ring} strokeWidth="2.5" strokeDasharray="3 3" />
        <text x="50" y={sub ? 47 : 56} textAnchor="middle" fontFamily="Jua, sans-serif" fontSize={label ? 24 : 30} fill={t.text}>
          {label || `Lv.${level}`}
        </text>
        {sub && <text x="50" y="66" textAnchor="middle" fontFamily="Jua, sans-serif" fontSize="12" fill={t.ring}>{sub}</text>}
      </svg>
    </div>
  )
}
