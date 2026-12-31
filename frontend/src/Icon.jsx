import { useId } from 'react'

// 线条图标：不用 emoji / 特殊字符（不同系统渲染不一致，有的直接显示成方块）
const P = {
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></>,
  auto: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" /></>,
  hand: <path d="M7 11.5V6a1.5 1.5 0 0 1 3 0v4.5V4a1.5 1.5 0 0 1 3 0v6.5V5a1.5 1.5 0 0 1 3 0v6.5V8a1.5 1.5 0 0 1 3 0v6.5c0 4-2.7 7-6.5 7-2.6 0-4.3-1-5.7-3L3.6 14a1.6 1.6 0 0 1 2.6-1.8L7 13.2" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" fill="currentColor" /><circle cx="15" cy="15" r="1" fill="currentColor" /><circle cx="15" cy="9" r="1" fill="currentColor" /><circle cx="9" cy="15" r="1" fill="currentColor" /></>,
  undo: <><path d="M4 9h10a6 6 0 0 1 0 12H8" /><path d="M8 5 4 9l4 4" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  shield: <path d="M12 3 4.5 6v6c0 4.5 3.2 7.9 7.5 9 4.3-1.1 7.5-4.5 7.5-9V6L12 3Z" />,
  link: <><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  next: <path d="M5 12h14M13 6l6 6-6 6" />,
  warn: <><path d="M12 3.5 2.5 20h19L12 3.5Z" /><path d="M12 10v4.5M12 17.2v.3" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.2a6.5 6.5 0 0 1 4 5.8" /></>,
  spark: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />,
  refresh: <><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v5h-5" /></>,
  more: <><circle cx="5" cy="12" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><circle cx="19" cy="12" r="1.5" fill="currentColor" /></>,
  chev: <path d="m6 9 6 6 6-6" />,
}

export default function Icon({ name, size = 18, className = '' }) {
  return (
    <svg className={'icon ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{P[name]}</svg>
  )
}

// 品牌标志：TaTa 原色紫橙图形标（Logo 2，裁去暗底不可见的深色小字，高清矢量）
export function Logo({ size = 24 }) {
  const uid = useId().replace(/:/g, '')
  const gt = `tata_t_${uid}`
  const gr = `tata_r_${uid}`
  const ga = `tata_a_${uid}`
  const width = Math.round(size * 1.56)
  return (
    <svg className="logo-mark" width={width} height={size} viewBox="322 316 356 218" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      <defs>
        <linearGradient id={gt} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2A45D1" />
          <stop offset="45%" stopColor="#4B2CD8" />
          <stop offset="100%" stopColor="#6B24D9" />
        </linearGradient>
        <linearGradient id={gr} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FF3E61" />
          <stop offset="35%" stopColor="#FF5653" />
          <stop offset="70%" stopColor="#FF7241" />
          <stop offset="100%" stopColor="#FF8338" />
        </linearGradient>
        <linearGradient id={ga} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#FF8338" />
          <stop offset="25%" stopColor="#FF4C59" />
          <stop offset="55%" stopColor="#6B24D9" />
          <stop offset="100%" stopColor="#2B43D1" />
        </linearGradient>
      </defs>
      <path d="M 335 373 C 335 345, 355 325, 385 325 L 520 325 C 520 342, 514 358, 495 373 L 444 373 L 444 445 C 444 465, 435 480, 418 490 C 405 498, 395 485, 395 465 L 395 373 L 335 373 Z" fill={`url(#${gt})`} />
      <path d="M 382 445 C 382 485, 412 525, 465 525 C 520 525, 560 480, 603 418 C 628 382, 665 325, 615 325 C 585 325, 555 365, 520 422 C 490 470, 460 500, 428 500 C 400 500, 382 470, 382 445 Z" fill={`url(#${gr})`} />
      <path d="M 520 422 C 555 365, 585 325, 615 325 C 645 325, 667 350, 667 385 L 667 525 L 645 525 L 645 425 C 645 395, 630 380, 605 380 C 592 380, 565 405, 532 435 Z" fill={`url(#${gr})`} />
      <path d="M 645 425 C 645 395, 630 380, 605 380 C 570 380, 535 425, 535 470 C 535 505, 560 525, 595 525 C 625 525, 645 505, 645 490 L 645 525 L 667 525 L 667 385 C 667 395, 645 405, 645 425 Z" fill={`url(#${ga})`} />
    </svg>
  )
}

export function Spinner({ label = '载入中' }) {
  return <div className="spinner" role="status"><Logo size={32} /><span>{label}</span></div>
}
