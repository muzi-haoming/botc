// 维多利亚机械黄铜天文钟盘 SVG（多层金属渐变 + 咬合齿轮 + 浮雕罗马数字 + 中央雕花新月齿轮）
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']

// 生成精确的机械齿轮路径
function gearPath(cx, cy, rOuter, rInner, teeth) {
  let d = ''
  const step = (Math.PI * 2) / teeth
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step
    const a1 = a0 + step * 0.22
    const a2 = a0 + step * 0.45
    const a3 = a0 + step * 0.67
    const pts = [
      [cx + rInner * Math.cos(a0), cy + rInner * Math.sin(a0)],
      [cx + rOuter * Math.cos(a1), cy + rOuter * Math.sin(a1)],
      [cx + rOuter * Math.cos(a2), cy + rOuter * Math.sin(a2)],
      [cx + rInner * Math.cos(a3), cy + rInner * Math.sin(a3)],
    ]
    d += (i === 0 ? `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}` : `L${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`)
    for (let k = 1; k < 4; k++) d += `L${pts[k][0].toFixed(1)},${pts[k][1].toFixed(1)}`
  }
  return d + 'Z'
}

const OUTER_GEARS = Array.from({ length: 12 }, (_, i) => {
  const rad = (((i * 30) - 90) * Math.PI) / 180
  return { x: 250 + 196 * Math.cos(rad), y: 250 + 196 * Math.sin(rad) }
})

export default function Astrolabe() {
  return (
    <svg className="astrolabe" viewBox="0 0 500 500" aria-hidden="true">
      <defs>
        <radialGradient id="astroBg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#261a36" stopOpacity="0.65" />
          <stop offset="68%" stopColor="#140e1f" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#0c0812" stopOpacity="0.98" />
        </radialGradient>
        <linearGradient id="brassRim" x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="#f8e3a6" />
          <stop offset="28%" stopColor="#c99d4e" />
          <stop offset="55%" stopColor="#7a5720" />
          <stop offset="82%" stopColor="#e6c478" />
          <stop offset="100%" stopColor="#946c2b" />
        </linearGradient>
        <linearGradient id="brassSoft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0d58c" stopOpacity="0.78" />
          <stop offset="50%" stopColor="#a67c33" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#e5c171" stopOpacity="0.72" />
        </linearGradient>
        <filter id="brassShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#000000" floodOpacity="0.75" />
        </filter>
      </defs>

      {/* 深紫绒面表盘底 */}
      <circle cx="250" cy="250" r="236" fill="url(#astroBg)" filter="url(#brassShadow)" />

      {/* 厚重外黄铜表圈（双层倒角） */}
      <circle cx="250" cy="250" r="234" fill="none" stroke="url(#brassRim)" strokeWidth="6.5" />
      <circle cx="250" cy="250" r="228" fill="none" stroke="#2c1d0a" strokeWidth="2" />
      <circle cx="250" cy="250" r="224" fill="none" stroke="url(#brassSoft)" strokeWidth="1.4" />
      <circle cx="250" cy="250" r="184" fill="none" stroke="url(#brassRim)" strokeWidth="3.2" />
      <circle cx="250" cy="250" r="179" fill="none" stroke="#2a1b0a" strokeWidth="1.2" />

      {/* 刻度环深铜底带 */}
      <circle cx="250" cy="250" r="204" fill="none" stroke="rgba(212,175,106,0.08)" strokeWidth="38" />

      {/* 外环 12 枚机械小齿轮 */}
      {OUTER_GEARS.map((g, idx) => (
        <g key={idx} opacity="0.58">
          <path d={gearPath(g.x, g.y, 12.5, 9.5, 10)} fill="url(#brassSoft)" stroke="#3b270e" strokeWidth="0.8" />
          <circle cx={g.x} cy={g.y} r="4.2" fill="#140e1f" stroke="#d4af6a" strokeWidth="1" />
        </g>
      ))}

      {/* 12 宫放射铜线与醒目罗马数字 */}
      {ROMAN.map((num, i) => {
        const deg = i * 30
        const rad = ((deg - 90) * Math.PI) / 180
        const x1 = 250 + 108 * Math.cos(rad)
        const y1 = 250 + 108 * Math.sin(rad)
        const x2 = 250 + 182 * Math.cos(rad)
        const y2 = 250 + 182 * Math.sin(rad)
        const tx = 250 + 205 * Math.cos(rad + Math.PI / 12)
        const ty = 250 + 205 * Math.sin(rad + Math.PI / 12)
        return (
          <g key={num}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="url(#brassSoft)" strokeWidth="1.1" strokeOpacity="0.52" />
            <text
              x={tx}
              y={ty}
              fill="url(#brassRim)"
              fontSize="16"
              fontWeight="700"
              fontFamily="Georgia, 'Times New Roman', serif"
              textAnchor="middle"
              dominantBaseline="central"
              transform={`rotate(${deg + 15} ${tx} ${ty})`}
            >
              {num}
            </text>
          </g>
        )
      })}

      {/* 60 分精密黄铜刻度 */}
      {Array.from({ length: 60 }, (_, i) => {
        const rad = ((i * 6 - 90) * Math.PI) / 180
        const r1 = i % 5 === 0 ? 172 : 176
        return (
          <line
            key={i}
            x1={250 + r1 * Math.cos(rad)}
            y1={250 + r1 * Math.sin(rad)}
            x2={250 + 182 * Math.cos(rad)}
            y2={250 + 182 * Math.sin(rad)}
            stroke="#e3c178"
            strokeWidth={i % 5 === 0 ? '1.5' : '0.8'}
            strokeOpacity={i % 5 === 0 ? '0.72' : '0.35'}
          />
        )
      })}

      {/* 内天文双环 */}
      <circle cx="250" cy="250" r="108" fill="rgba(16,11,24,0.72)" stroke="url(#brassRim)" strokeWidth="2.8" />
      <circle cx="250" cy="250" r="101" fill="none" stroke="url(#brassSoft)" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.65" />

      {/* 中央雕花新月与咬合机械齿轮暗纹（低对比浮雕，不干扰文字阅读） */}
      <g opacity="0.22">
        <path
          d="M254 176a74 74 0 1 0 38 136 58 58 0 1 1-38-136Z"
          fill="url(#brassRim)"
        />
        <path d={gearPath(276, 232, 30, 24, 14)} fill="url(#brassSoft)" stroke="#2c1d0a" strokeWidth="1" />
        <circle cx="276" cy="232" r="11" fill="#120d1c" stroke="#d4af6a" strokeWidth="1.5" />
        <path d={gearPath(248, 272, 22, 17, 11)} fill="url(#brassSoft)" stroke="#2c1d0a" strokeWidth="1" />
        <circle cx="248" cy="272" r="8" fill="#120d1c" stroke="#d4af6a" strokeWidth="1.3" />
        <line x1="250" y1="250" x2="296" y2="204" stroke="#f0d58c" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="250" cy="250" r="5" fill="#f0d58c" />
      </g>
    </svg>
  )
}
