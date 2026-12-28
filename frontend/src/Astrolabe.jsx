import { useId } from 'react'
import dialNight from './assets/art/dial.jpg'
import dialDay from './assets/art/dial_day.jpg'

// 百年古董做旧黄铜天文钟盘：昼夜高精贴图 + 复古铜锈暗角做旧层 + 3D 双斜面做旧铸铜主/副指针
export default function Astrolabe({ phase = 'night', angle = null, subAngle = null }) {
  const uid = useId().replace(/:/g, '')
  const isDay = phase === 'day'

  const idPatina = `pat_${uid}`
  const idVig = `vig_${uid}`
  const idGrain = `grn_${uid}`
  const idLeft = `hl_${uid}`
  const idRight = `hr_${uid}`
  const idCap = `hc_${uid}`
  const idSubL = `sl_${uid}`
  const idSubR = `sr_${uid}`
  const idShadow = `sh_${uid}`
  const idMetal = `mt_${uid}`
  const idCutout = `ct_${uid}`

  return (
    <>
      <img className={'astrolabe-img night-dial' + (isDay ? ' hidden' : '')} src={dialNight} alt="" aria-hidden="true" draggable="false" />
      <img className={'astrolabe-img day-dial' + (isDay ? ' show' : '')} src={dialDay} alt="" aria-hidden="true" draggable="false" />

      {/* 轮盘统一做旧包浆层：百年烛火熏染暗角 + 微弱铜锈磨损噪点 + 氧化铜内环 */}
      <svg className="dial-patina-svg" viewBox="0 0 500 500" aria-hidden="true">
        <defs>
          <radialGradient id={idVig} cx="50%" cy="48%" r="52%">
            <stop offset="0%" stopColor="#1b1208" stopOpacity="0.02" />
            <stop offset="56%" stopColor="#26180a" stopOpacity="0.14" />
            <stop offset="84%" stopColor="#170e07" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#0a0604" stopOpacity="0.74" />
          </radialGradient>
          <filter id={idGrain} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="11" result="noise" />
            <feColorMatrix type="matrix" values="
              0.38 0 0 0 0.16
              0.30 0 0 0 0.11
              0.16 0 0 0 0.05
              0    0 0 0.24 0" in="noise" result="sepiaNoise" />
          </filter>
          <clipPath id={idPatina}>
            <circle cx="250" cy="250" r="241" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${idPatina})`}>
          {/* 细微金属做旧磨损颗粒 */}
          <rect width="500" height="500" filter={`url(#${idGrain})`} opacity={isDay ? '0.42' : '0.52'} />
          {/* 复古暖棕暗角与氧化边缘 */}
          <circle cx="250" cy="250" r="241" fill={`url(#${idVig})`} />
          {/* 局部磨损暗斑（增强手工作旧不均匀感） */}
          <ellipse cx="165" cy="145" rx="95" ry="62" fill="#2c1c0c" opacity="0.12" transform="rotate(-24 165 145)" />
          <ellipse cx="345" cy="350" rx="110" ry="70" fill="#180e06" opacity="0.16" transform="rotate(18 345 350)" />
          {/* 古旧暗铜内刻线 */}
          <circle cx="250" cy="250" r="236" fill="none" stroke="#6f5226" strokeWidth="1.2" strokeOpacity="0.48" />
          <circle cx="250" cy="250" r="229" fill="none" stroke="#26180a" strokeWidth="1.4" strokeOpacity="0.55" strokeDasharray="3 7" />
        </g>
      </svg>

      {/* 副指针：氧化暗锈赤铜双斜面细针（与主指针同款做旧铸铜肌理） */}
      {subAngle != null && (
        <svg
          className="clock-hand-svg sub-hand"
          viewBox="0 0 500 500"
          aria-hidden="true"
          style={{ transform: `rotate(${subAngle}deg)` }}
        >
          <defs>
            <linearGradient id={idSubL} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9d4c3b" />
              <stop offset="48%" stopColor="#6c2c22" />
              <stop offset="100%" stopColor="#35130f" />
            </linearGradient>
            <linearGradient id={idSubR} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#61251d" />
              <stop offset="55%" stopColor="#3e1511" />
              <stop offset="100%" stopColor="#1e0807" />
            </linearGradient>
            <filter id={`${idShadow}_s`} x="-30%" y="-20%" width="160%" height="145%">
              <feDropShadow dx="1.8" dy="3.5" stdDeviation="2.6" floodColor="#07040a" floodOpacity="0.84" />
            </filter>
            <filter id={`${idMetal}_s`} x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="3" seed="19" result="n" />
              <feColorMatrix type="matrix" values="
                0 0 0 0 0.14
                0 0 0 0 0.08
                0 0 0 0 0.04
                0 0 0 0.30 0" in="n" result="tarnish" />
              <feComposite in="tarnish" in2="SourceAlpha" operator="in" result="clippedTarnish" />
              <feBlend in="SourceGraphic" in2="clippedTarnish" mode="multiply" />
            </filter>
          </defs>
          <g filter={`url(#${idShadow}_s)`}>
            <g filter={`url(#${idMetal}_s)`}>
              {/* 左侧受光面 */}
              <path d="M250 88 L246.5 130 L248.2 250 L246 276 L250 284 L250 88 Z" fill={`url(#${idSubL})`} />
              {/* 右侧背光暗面 */}
              <path d="M250 88 L253.5 130 L251.8 250 L254 276 L250 284 L250 88 Z" fill={`url(#${idSubR})`} />
              {/* 细氧化暗边与微脊线 */}
              <path d="M250 88 L253.5 130 L251.8 250 L254 276 L250 284 L246 276 L248.2 250 L246.5 130 Z"
                fill="none" stroke="#220b09" strokeWidth="1.05" />
              <line x1="250" y1="96" x2="250" y2="274" stroke="#c88d68" strokeWidth="0.65" strokeOpacity="0.42" />
              <circle cx="250" cy="272" r="4.8" fill="none" stroke="#763729" strokeWidth="1.5" />
            </g>
          </g>
        </svg>
      )}

      {/* 主指针：百年做旧古董铸铜哥特教堂指针（双斜面 3D 中脊 + 氧化颗粒纹理 + 真实深影 + 螺丝铆钉） */}
      {angle != null && (
        <svg
          className="clock-hand-svg"
          viewBox="0 0 500 500"
          aria-hidden="true"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <defs>
            {/* 左侧受光古铜斜面（克制做旧暖铜，彻底告别高饱和塑料黄） */}
            <linearGradient id={idLeft} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d9be83" />
              <stop offset="28%" stopColor="#b08a49" />
              <stop offset="68%" stopColor="#7a5926" />
              <stop offset="100%" stopColor="#4f3615" />
            </linearGradient>
            {/* 右侧背光氧化暗铜斜面 */}
            <linearGradient id={idRight} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8f6c35" />
              <stop offset="32%" stopColor="#65471c" />
              <stop offset="72%" stopColor="#422c10" />
              <stop offset="100%" stopColor="#281807" />
            </linearGradient>
            {/* 中心古铜铆钉渐变 */}
            <radialGradient id={idCap} cx="38%" cy="34%" r="68%">
              <stop offset="0%" stopColor="#dcc188" />
              <stop offset="45%" stopColor="#8d682d" />
              <stop offset="85%" stopColor="#472f10" />
              <stop offset="100%" stopColor="#261707" />
            </radialGradient>
            {/* 真实物理双层落影（无荧光发光） */}
            <filter id={idShadow} x="-35%" y="-20%" width="170%" height="145%">
              <feDropShadow dx="2.4" dy="4.2" stdDeviation="2.6" floodColor="#050308" floodOpacity="0.88" />
              <feDropShadow dx="0" dy="9" stdDeviation="6.5" floodColor="#050308" floodOpacity="0.58" />
            </filter>
            {/* 金属表面细微氧化斑驳做旧滤镜 */}
            <filter id={idMetal} x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" result="n" />
              <feColorMatrix type="matrix" values="
                0 0 0 0 0.14
                0 0 0 0 0.09
                0 0 0 0 0.04
                0 0 0 0.28 0" in="n" result="tarnish" />
              <feComposite in="tarnish" in2="SourceAlpha" operator="in" result="clippedTarnish" />
              <feBlend in="SourceGraphic" in2="clippedTarnish" mode="multiply" />
            </filter>
            {/* 真实镂空遮罩（菱窗与尾孔可透出底层钟盘齿轮） */}
            <mask id={idCutout}>
              <rect width="500" height="500" fill="white" />
              <path d="M250 142 L255.2 155 L250 168 L244.8 155 Z" fill="black" />
              <circle cx="250" cy="296" r="3.4" fill="black" />
            </mask>
          </defs>

          <g filter={`url(#${idShadow})`}>
            <g filter={`url(#${idMetal})`}>
              <g mask={`url(#${idCutout})`}>
                {/* 左侧受光斜面 */}
                <path
                  d="M250 68 L244 114 L247.2 135 C238.5 144 238.5 166 246.8 175 L246.2 238 L240.5 250 L246.2 262 L244.5 292 L240 302 C243.5 307 247 309 250 310 L250 68 Z"
                  fill={`url(#${idLeft})`}
                />
                {/* 右侧背光暗面 */}
                <path
                  d="M250 68 L256 114 L252.8 135 C261.5 144 261.5 166 253.2 175 L253.8 238 L259.5 250 L253.8 262 L255.5 292 L260 302 C256.5 307 253 309 250 310 L250 68 Z"
                  fill={`url(#${idRight})`}
                />
              </g>
              {/* 深古铜铸边轮廓 */}
              <path
                d="M250 68 L256 114 L252.8 135 C261.5 144 261.5 166 253.2 175 L253.8 238 L259.5 250 L253.8 262 L255.5 292 L260 302 C256.5 307 253 309 250 310 C247 309 243.5 307 240 302 L244.5 292 L246.2 262 L240.5 250 L246.2 238 L246.8 175 C238.5 166 238.5 144 247.2 135 L244 114 Z"
                fill="none"
                stroke="#231507"
                strokeWidth="1.45"
                strokeLinejoin="round"
              />
              {/* 立体中脊高光微线（铸铜棱线） */}
              <line x1="250" y1="76" x2="250" y2="138" stroke="#ead6a6" strokeWidth="0.9" strokeOpacity="0.62" />
              <line x1="250" y1="175" x2="250" y2="236" stroke="#dfc284" strokeWidth="0.85" strokeOpacity="0.52" />
              <line x1="250" y1="264" x2="250" y2="291" stroke="#c8a665" strokeWidth="0.8" strokeOpacity="0.45" />

              {/* 哥特镂空菱窗（真透底 + 内壁暗铜倒角） */}
              <path d="M250 142 L255.2 155 L250 168 L244.8 155 Z" fill="none" stroke="#2c1b09" strokeWidth="1.35" />
              <path d="M250 144.5 L253.6 155 L250 165.5" fill="none" stroke="#b99352" strokeWidth="0.65" strokeOpacity="0.65" />

              {/* 尾部配重镂空孔（真透底） */}
              <circle cx="250" cy="296" r="3.4" fill="none" stroke="#301e0a" strokeWidth="1.25" />

              {/* 中心多层古董黄铜铆钉与一字螺丝槽 */}
              <circle cx="250" cy="250" r="15.5" fill={`url(#${idCap})`} stroke="#211306" strokeWidth="1.7" />
              <circle cx="250" cy="250" r="11.4" fill="none" stroke="#2b1a09" strokeWidth="1.2" strokeOpacity="0.85" />
              <circle cx="250" cy="250" r="10.2" fill="none" stroke="#d5b87c" strokeWidth="0.65" strokeOpacity="0.48" />
              <circle cx="250" cy="250" r="6.4" fill={`url(#${idCap})`} stroke="#211306" strokeWidth="1.2" />
              <line x1="246.2" y1="248.2" x2="253.8" y2="251.8" stroke="#1b1005" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="246.4" y1="247.4" x2="253.6" y2="251.0" stroke="#e2c78c" strokeWidth="0.5" strokeOpacity="0.45" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      )}
    </>
  )
}
