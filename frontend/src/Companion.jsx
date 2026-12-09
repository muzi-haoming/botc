import { useId } from 'react'

// 风格 A：维多利亚哥特鎏金浮雕角色纹章（22 暗流涌动角色 + 说书人钟楼纹章）
// 采用唯一 ID 的黄金渐变描边 + 暖金半透明微填充，呈现压铸金属徽章质感。

export const ST_LINES = []

const makeSigils = (gStroke, gFill) => ({
  washerwoman: (
    <>
      <path d="M9 22h30l-3.5 14.5a3 3 0 0 1-3 2.5H15.5a3 3 0 0 1-3-2.5L9 22Z" fill={gFill} />
      <path d="M7 22h34M12.5 29h23" />
      <circle cx="17" cy="15.5" r="2.8" fill={gFill} />
      <circle cx="25" cy="12" r="4" fill={gFill} />
      <circle cx="33" cy="16" r="2.4" fill={gFill} />
    </>
  ),
  librarian: (
    <>
      <path d="M24 14c-4.5-3.2-10.5-3.2-15-1v22c4.5-2.2 10.5-2.2 15 1 4.5-3.2 10.5-3.2 15-1V13c-4.5-2.2-10.5-2.2-15 1Z" fill={gFill} />
      <path d="M24 14v22M13 19.5h6.5M13 25h6.5M28.5 19.5H35M28.5 25H35" />
    </>
  ),
  investigator: (
    <>
      <circle cx="20.5" cy="20.5" r="11" fill={gFill} />
      <circle cx="20.5" cy="20.5" r="6.5" strokeOpacity="0.55" />
      <path d="M28.5 28.5 39 39" strokeWidth="3.4" />
      <path d="M17 16a5.5 5.5 0 0 1 6-1" />
    </>
  ),
  chef: (
    <>
      <path d="M14 26c-4.2 0-6.5-3.2-6.5-7S10.2 12 14.5 12c1.4-3.3 5-5.5 9.5-5.5s8.1 2.2 9.5 5.5c4.3 0 7 3.2 7 7s-2.3 7-6.5 7v11H14V26Z" fill={gFill} />
      <path d="M14 26h20M14 32h20" />
    </>
  ),
  empath: (
    <>
      <path d="M6 24c5-7.8 11.2-11.5 18-11.5S37 16.2 42 24c-5 7.8-11.2 11.5-18 11.5S11 31.8 6 24Z" fill={gFill} />
      <circle cx="24" cy="24" r="6.2" fill={gFill} />
      <circle cx="24" cy="24" r="2.6" fill={gStroke} stroke="none" />
      <path d="M24 7v3.2M13 9.5l2 2.8M35 9.5l-2 2.8" strokeOpacity="0.72" />
    </>
  ),
  fortune_teller: (
    <>
      <circle cx="24" cy="20" r="12" fill={gFill} />
      <path d="M18.5 15a6.5 6.5 0 0 1 8-1" strokeOpacity="0.8" />
      <path d="M15 32h18l3.5 7h-25L15 32Z" fill={gFill} />
      <path d="M24 16.5v7M20.5 20h7" />
    </>
  ),
  undertaker: (
    <>
      <path d="M24 8v18M19 8h10" strokeWidth="2.8" />
      <path d="M17 26h14l-2.2 11a4.8 4.8 0 0 1-9.6 0L17 26Z" fill={gFill} />
      <path d="M11 40h26" strokeOpacity="0.65" />
    </>
  ),
  monk: (
    <>
      <path d="M24 8 37 13.5V24c0 8.5-5.4 13.8-13 17-7.6-3.2-13-8.5-13-17V13.5L24 8Z" fill={gFill} />
      <path d="M24 15v16M17 22.5h14" strokeWidth="2.6" />
    </>
  ),
  ravenkeeper: (
    <>
      <path d="M7 20c5.5-5.5 11.8-5.5 17 0 5.2-5.5 11.5-5.5 17 0-5.5 1.4-9.8 4.6-12.8 10L24 38l-4.2-8c-3-5.4-7.3-8.6-12.8-10Z" fill={gFill} />
      <circle cx="24" cy="17.5" r="2.5" fill={gStroke} stroke="none" />
      <path d="M24 14.5V11" />
    </>
  ),
  virgin: (
    <>
      <path d="M24 39V13" />
      <path d="M24 22c-6.5-1-11-5.5-11-11 5.5 0 10 3.5 11 11Z" fill={gFill} />
      <path d="M24 22c6.5-1 11-5.5 11-11-5.5 0-10 3.5-11 11Z" fill={gFill} />
      <path d="M24 33c-5.5-1-9-4.5-10-9 4.5 0 8 2.5 10 9Z" fill={gFill} />
      <path d="M24 33c5.5-1 9-4.5 10-9-4.5 0-8 2.5-10 9Z" fill={gFill} />
    </>
  ),
  slayer: (
    <>
      <path d="M14 9c10.5 4.5 10.5 25.5 0 30" strokeWidth="2.8" />
      <path d="M14 9v30" strokeOpacity="0.55" />
      <path d="M10 24h27M31.5 18.5 37 24l-5.5 5.5" strokeWidth="2.6" />
      <path d="M10 20.5 13.5 24 10 27.5" />
    </>
  ),
  soldier: (
    <>
      <path d="M12 10h24v13.5c0 8.5-4.8 13.8-12 17-7.2-3.2-12-8.5-12-17V10Z" fill={gFill} />
      <path d="M12 19l24-5.5M14 29.5l20-5.5" />
    </>
  ),
  mayor: (
    <>
      <path d="M14 31 16.5 11h15L34 31H14Z" fill={gFill} />
      <path d="M8 31h32" strokeWidth="2.8" />
      <path d="M15 24.5h18" />
      <circle cx="24" cy="24.5" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  butler: (
    <>
      <path d="M24 11a10 10 0 0 0-10 10v7l-3.5 4.5h27L34 28v-7a10 10 0 0 0-10-10Z" fill={gFill} />
      <path d="M20.5 32.5a3.5 3.5 0 0 0 7 0M24 7.5V11" />
    </>
  ),
  drunk: (
    <>
      <path d="M15 10h18l-1.8 11.5a7.2 7.2 0 0 1-14.4 0L15 10Z" fill={gFill} />
      <path d="M24 28.5V39M17 39h14" strokeWidth="2.6" />
      <path d="M15.8 17.5c3.5 2.2 13-2.2 16.4 0" />
    </>
  ),
  recluse: (
    <>
      <path d="M18.5 12h11l2.5 5.5v15l-2.5 4.5h-11L16 32.5v-15L18.5 12Z" fill={gFill} />
      <path d="M20.5 12a3.5 3.5 0 0 1 7 0M16 17.5h16M16 32.5h16" />
      <path d="M24 21.5c2.4 2.8 2.4 5.8 0 7.5-2.4-1.7-2.4-4.7 0-7.5Z" fill={gStroke} stroke="none" />
    </>
  ),
  saint: (
    <>
      <ellipse cx="24" cy="11" rx="10" ry="2.8" />
      <path d="M16 18.5h16l-2.2 10a5.8 5.8 0 0 1-11.6 0L16 18.5Z" fill={gFill} />
      <path d="M24 34v6M18 40h12" />
    </>
  ),
  poisoner: (
    <>
      <path d="M29.5 8.5 39.5 18.5l-3.2 3.2-10-10 3.2-3.2Z" fill={gFill} />
      <path d="M27.5 13 13 27.5a7.2 7.2 0 0 0 10.2 10.2L37.5 23" fill={gFill} />
      <path d="M14.5 30.5h12.5" />
      <circle cx="19.5" cy="34" r="1.5" fill={gStroke} stroke="none" />
    </>
  ),
  spy: (
    <>
      <path d="M8 22c2.2-5.5 7.5-7.8 16-4.5 8.5-3.3 13.8-1 16 4.5-1.2 6.5-6.5 9.8-12.8 7.5-2.2-.8-4.2-.8-6.4 0C14.5 31.8 9.2 28.5 8 22Z" fill={gFill} />
      <ellipse cx="17" cy="23.5" rx="3.6" ry="2.2" fill="#0e0b14" />
      <ellipse cx="31" cy="23.5" rx="3.6" ry="2.2" fill="#0e0b14" />
    </>
  ),
  scarlet_woman: (
    <>
      <path d="M8 24c4.5-5.5 10-6.8 16-2.2 6-4.6 11.5-3.3 16 2.2-4.5 6.8-10 9-16 9S12.5 30.8 8 24Z" fill={gFill} />
      <path d="M10.5 24c4.5 2.2 9 2.2 13.5 1 4.5 1.2 9 1.2 13.5-1" />
    </>
  ),
  baron: (
    <>
      <path d="M9 32 12.5 14l7.5 7.5L24 12l4 9.5 7.5-7.5L39 32H9Z" fill={gFill} />
      <path d="M10 37.5h28" strokeWidth="2.6" />
      <circle cx="24" cy="26.5" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  imp: (
    <>
      <path d="M24 9v31" strokeWidth="2.8" />
      <path d="M13 15v6.5a11 11 0 0 0 22 0V15" strokeWidth="2.6" />
      <path d="M20.5 13 24 8.5 27.5 13M9.5 18.5 13 14l3.5 4.5M31.5 18.5 35 14l3.5 4.5" />
    </>
  ),
  storyteller: (
    <>
      <path d="M29 10a13 13 0 1 0 7.5 23 10.5 10.5 0 1 1-7.5-23Z" fill={gFill} />
      <circle cx="28" cy="24" r="5.5" strokeOpacity="0.8" />
      <path d="M28 24v-4M28 24l3 2" />
    </>
  ),
  veiled: (
    <>
      <circle cx="24" cy="19.5" r="5.5" fill={gFill} />
      <path d="M21 24.5 19 36h10l-2-11.5" fill={gFill} />
      <circle cx="24" cy="24" r="16" strokeDasharray="3 4" strokeOpacity="0.5" />
    </>
  ),
})

export default function Companion({ role, veiled, size = 48, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const sid = `gS_${uid}`
  const fid = `gF_${uid}`
  const shid = `gSh_${uid}`
  const sigils = makeSigils(`url(#${sid})`, `url(#${fid})`)
  const key = veiled || !role || !sigils[role] ? 'veiled' : role
  return (
    <span className={`sigil ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none" stroke={`url(#${sid})`}
        strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          <linearGradient id={sid} gradientUnits="userSpaceOnUse" x1="6" y1="6" x2="42" y2="42">
            <stop offset="0%" stopColor="#fff7d8" />
            <stop offset="42%" stopColor="#e8c474" />
            <stop offset="78%" stopColor="#c49540" />
            <stop offset="100%" stopColor="#9c6f24" />
          </linearGradient>
          <linearGradient id={fid} gradientUnits="userSpaceOnUse" x1="24" y1="8" x2="24" y2="40">
            <stop offset="0%" stopColor="#fce8aa" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#7a5618" stopOpacity="0.14" />
          </linearGradient>
          <filter id={shid} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.3" floodColor="#09060d" floodOpacity="0.88" />
          </filter>
        </defs>
        <g filter={`url(#${shid})`}>{sigils[key]}</g>
      </svg>
    </span>
  )
}
