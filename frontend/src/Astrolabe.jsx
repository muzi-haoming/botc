import dialNight from './assets/art/dial.jpg'
import dialDay from './assets/art/dial_day.jpg'

// 高精美术贴图：夜晚雕花新月钟盘 / 白天雕花太阳钟盘（丝滑淡入淡出切换）+ 独立旋转鎏金主指针 & 绯红副指针
export default function Astrolabe({ phase = 'night', angle = null, subAngle = null }) {
  const isDay = phase === 'day'
  return (
    <>
      <img className={'astrolabe-img night-dial' + (isDay ? ' hidden' : '')} src={dialNight} alt="" aria-hidden="true" draggable="false" />
      <img className={'astrolabe-img day-dial' + (isDay ? ' show' : '')} src={dialDay} alt="" aria-hidden="true" draggable="false" />
      {subAngle != null && (
        <svg
          className="clock-hand-svg sub-hand"
          viewBox="0 0 500 500"
          aria-hidden="true"
          style={{ transform: `rotate(${subAngle}deg)` }}
        >
          <defs>
            <linearGradient id="subHandGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ff8a96" />
              <stop offset="55%" stopColor="#c94657" />
              <stop offset="100%" stopColor="#6e1a26" />
            </linearGradient>
          </defs>
          <path
            d="M250 86 L254 134 L251.5 250 L248.5 250 L246 134 Z"
            fill="url(#subHandGrad)"
            stroke="#fff0c4"
            strokeWidth="0.7"
            strokeOpacity="0.65"
          />
        </svg>
      )}
      {angle != null && (
        <svg
          className="clock-hand-svg"
          viewBox="0 0 500 500"
          aria-hidden="true"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <defs>
            <linearGradient id="handBrass" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#b08230" />
              <stop offset="48%" stopColor="#fff6d6" />
              <stop offset="100%" stopColor="#9c7024" />
            </linearGradient>
            <filter id="handGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#000" floodOpacity="0.88" />
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#ebd094" floodOpacity="0.48" />
            </filter>
          </defs>
          <g filter="url(#handGlow)">
            <path
              d="M250 70 L258 122 L253.5 144 C263 151 263 169 253.5 176 L254.5 242 L262 250 L254.5 258 L256 290 L250 304 L244 290 L245.5 258 L238 250 L245.5 242 L246.5 176 C237 169 237 151 246.5 144 L242 122 Z"
              fill="url(#handBrass)"
              stroke="#3b2609"
              strokeWidth="1.2"
            />
            <path d="M250 147 L254.5 160 L250 173 L245.5 160 Z" fill="#140e1f" />
            <circle cx="250" cy="250" r="13.5" fill="url(#handBrass)" stroke="#3b2609" strokeWidth="1.6" />
            <circle cx="250" cy="250" r="6" fill="#1a1226" stroke="#fff0c4" strokeWidth="1.5" />
            <circle cx="250" cy="250" r="2.4" fill="#fff6d6" />
          </g>
        </svg>
      )}
    </>
  )
}
