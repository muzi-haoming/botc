// 维多利亚风格黄铜天文钟盘 SVG（纯装饰底层，零交互开销）
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']

export default function Astrolabe() {
  return (
    <svg className="astrolabe" viewBox="0 0 500 500" aria-hidden="true">
      <defs>
        <radialGradient id="astroGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#d4af6a" stopOpacity="0.14" />
          <stop offset="58%" stopColor="#201630" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0e0b14" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="brassStroke" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e8cc88" stopOpacity="0.82" />
          <stop offset="50%" stopColor="#a8823c" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#e0be74" stopOpacity="0.8" />
        </linearGradient>
      </defs>

      <circle cx="250" cy="250" r="238" fill="url(#astroGlow)" />

      {/* 外黄铜双环 */}
      <circle cx="250" cy="250" r="228" fill="none" stroke="url(#brassStroke)" strokeWidth="2.2" />
      <circle cx="250" cy="250" r="221" fill="none" stroke="url(#brassStroke)" strokeWidth="0.9" strokeOpacity="0.7" />
      <circle cx="250" cy="250" r="192" fill="none" stroke="url(#brassStroke)" strokeWidth="1.2" strokeOpacity="0.65" />

      {/* 12 宫放射细金线与罗马数字刻度 */}
      {ROMAN.map((num, i) => {
        const deg = i * 30
        const rad = ((deg - 90) * Math.PI) / 180
        const x1 = 250 + 114 * Math.cos(rad)
        const y1 = 250 + 114 * Math.sin(rad)
        const x2 = 250 + 221 * Math.cos(rad)
        const y2 = 250 + 221 * Math.sin(rad)
        const tx = 250 + 206 * Math.cos(rad + Math.PI / 12)
        const ty = 250 + 206 * Math.sin(rad + Math.PI / 12)
        return (
          <g key={num}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#c8a45d" strokeWidth="0.8" strokeOpacity="0.32" />
            <text
              x={tx}
              y={ty}
              fill="#d4af6a"
              fillOpacity="0.52"
              fontSize="12"
              fontFamily="Georgia, serif"
              textAnchor="middle"
              dominantBaseline="central"
              transform={`rotate(${deg + 15} ${tx} ${ty})`}
            >
              {num}
            </text>
          </g>
        )
      })}

      {/* 60 分细刻度 */}
      {Array.from({ length: 60 }, (_, i) => {
        const rad = ((i * 6 - 90) * Math.PI) / 180
        const r1 = i % 5 === 0 ? 186 : 189
        return (
          <line
            key={i}
            x1={250 + r1 * Math.cos(rad)}
            y1={250 + r1 * Math.sin(rad)}
            x2={250 + 192 * Math.cos(rad)}
            y2={250 + 192 * Math.sin(rad)}
            stroke="#d4af6a"
            strokeWidth={i % 5 === 0 ? '1.1' : '0.6'}
            strokeOpacity={i % 5 === 0 ? '0.55' : '0.3'}
          />
        )
      })}

      {/* 内天文环与细虚线 */}
      <circle cx="250" cy="250" r="114" fill="none" stroke="url(#brassStroke)" strokeWidth="1.4" strokeOpacity="0.6" />
      <circle cx="250" cy="250" r="106" fill="none" stroke="#d4af6a" strokeWidth="0.8" strokeDasharray="3 5" strokeOpacity="0.45" />
    </svg>
  )
}
