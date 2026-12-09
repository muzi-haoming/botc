import dialImg from './assets/art/dial.jpg'

// 高精美术贴图：维多利亚做旧黄铜机械天文钟盘 + 可平滑旋转的独立鎏金指针
export default function Astrolabe({ angle = null }) {
  return (
    <>
      <img className="astrolabe-img" src={dialImg} alt="" aria-hidden="true" draggable="false" />
      {angle != null && (
        <svg
          className="clock-hand-svg"
          viewBox="0 0 500 500"
          aria-hidden="true"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <defs>
            <linearGradient id="handBrass" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#9c7228" />
              <stop offset="45%" stopColor="#fff1c4" />
              <stop offset="100%" stopColor="#8d6420" />
            </linearGradient>
            <filter id="handShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#000" floodOpacity="0.85" />
            </filter>
          </defs>
          <g filter="url(#handShadow)">
            {/* 维多利亚镂空长指针（从中心指向 12 点钟外圈座位） */}
            <path
              d="M250 74 L257 122 L253 145 C262 152 262 168 253 175 L254 242 L262 250 L254 258 L256 292 L250 304 L244 292 L246 258 L238 250 L246 242 L247 175 C238 168 238 152 247 145 L243 122 Z"
              fill="url(#handBrass)"
              stroke="#3b2609"
              strokeWidth="1.2"
            />
            {/* 指针头部菱形镂空 */}
            <path d="M250 148 L254 160 L250 172 L246 160 Z" fill="#140e1f" />
            {/* 中心黄铜铆钉轴心 */}
            <circle cx="250" cy="250" r="13" fill="url(#handBrass)" stroke="#3b2609" strokeWidth="1.6" />
            <circle cx="250" cy="250" r="6" fill="#1a1226" stroke="#f8e3a6" strokeWidth="1.4" />
            <circle cx="250" cy="250" r="2.2" fill="#fff1c4" />
          </g>
        </svg>
      )}
    </>
  )
}
