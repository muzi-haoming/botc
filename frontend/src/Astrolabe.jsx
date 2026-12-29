import { useId } from 'react'
import dialNight from './assets/art/dial.jpg'
import dialDay from './assets/art/dial_day.jpg'
import hand3d from './assets/art/hand_3d.png'

// 百年古董做旧黄铜天文钟盘：去假指针昼夜贴图 + 复古铜锈暗角做旧层 + 真 3D 浮雕维多利亚雕花铸铜指针
export default function Astrolabe({ phase = 'night', angle = null, subAngle = null }) {
  const uid = useId().replace(/:/g, '')
  const isDay = phase === 'day'

  const idPatina = `pat_${uid}`
  const idVig = `vig_${uid}`
  const idGrain = `grn_${uid}`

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
          <rect width="500" height="500" filter={`url(#${idGrain})`} opacity={isDay ? '0.42' : '0.52'} />
          <circle cx="250" cy="250" r="241" fill={`url(#${idVig})`} />
          <ellipse cx="165" cy="145" rx="95" ry="62" fill="#2c1c0c" opacity="0.12" transform="rotate(-24 165 145)" />
          <ellipse cx="345" cy="350" rx="110" ry="70" fill="#180e06" opacity="0.16" transform="rotate(18 345 350)" />
          <circle cx="250" cy="250" r="236" fill="none" stroke="#6f5226" strokeWidth="1.2" strokeOpacity="0.48" />
          <circle cx="250" cy="250" r="229" fill="none" stroke="#26180a" strokeWidth="1.4" strokeOpacity="0.55" strokeDasharray="3 7" />
        </g>
      </svg>

      {/* 副指针（目标选择辅助指向）：同源真 3D 铸铜缩窄暗赤铜短针 */}
      {subAngle != null && (
        <img
          className="clock-hand-3d sub-hand"
          src={hand3d}
          alt=""
          aria-hidden="true"
          draggable="false"
          style={{ transform: `rotate(${subAngle}deg) scale(0.84)` }}
        />
      )}

      {/* 主指针：真 3D 浮雕维多利亚雕花铸铜指针（圆心 50%/50% 严格校准，镂空真透底） */}
      {angle != null && (
        <img
          className="clock-hand-3d"
          src={hand3d}
          alt=""
          aria-hidden="true"
          draggable="false"
          style={{ transform: `rotate(${angle}deg)` }}
        />
      )}
    </>
  )
}
