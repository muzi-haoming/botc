import { useId } from 'react'

// 风格 A：维多利亚哥特鎏金浮雕角色纹章（全三官方剧本 72 角色 + 说书人钟楼纹章）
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

  // ===== 《黯月初升》(BMR) 25 角色 =====
  grandmother: (
    <>
      <circle cx="15.5" cy="24" r="6.5" fill={gFill} />
      <circle cx="32.5" cy="24" r="6.5" fill={gFill} />
      <path d="M22 24c1.2-1.6 2.8-1.6 4 0M9 22l2-6.5M39 22l-2-6.5" />
      <path d="M15.5 30.5c1 4.5 4.2 7.5 8.5 7.5s7.5-3 8.5-7.5" strokeDasharray="2 3" strokeOpacity="0.72" />
    </>
  ),
  sailor: (
    <>
      <circle cx="24" cy="11.5" r="3.5" fill={gFill} />
      <path d="M24 15v23M16.5 20.5h15" strokeWidth="2.6" />
      <path d="M11 28c1.5 6.8 6.8 10 13 10s11.5-3.2 13-10" strokeWidth="2.6" />
      <path d="M8.5 30 11 27l3 2.5M39.5 30 37 27l-3 2.5" />
    </>
  ),
  chambermaid: (
    <>
      <circle cx="24" cy="15.5" r="6" fill={gFill} />
      <circle cx="24" cy="15.5" r="2.2" fill="#0e0b14" />
      <path d="M24 21.5V39M24 31h6.5M24 35.5h5" strokeWidth="2.6" />
      <path d="M13 11.5c3-2.5 6.5-3.5 11-3.5s8 1 11 3.5" strokeOpacity="0.7" />
    </>
  ),
  exorcist: (
    <>
      <path d="M24 8v32M13 18.5h22" strokeWidth="2.8" />
      <circle cx="24" cy="18.5" r="7.5" fill={gFill} />
      <path d="M17.5 12l-3-3M30.5 12l3-3M17.5 25l-3 3M30.5 25l3 3" strokeOpacity="0.75" />
    </>
  ),
  innkeeper: (
    <>
      <path d="M13 14h18v19a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5V14Z" fill={gFill} />
      <path d="M31 18h4a4 4 0 0 1 0 10h-4" />
      <path d="M12 14c1.5-3.5 5-4.5 7.5-3 1.5-2.5 5.5-2.5 7 0 2.5-1.5 5.5-.5 6 3" />
      <path d="M18 20v12M26 20v12" strokeOpacity="0.65" />
    </>
  ),
  gambler: (
    <>
      <rect x="11" y="11" width="26" height="26" rx="5" fill={gFill} />
      <circle cx="18" cy="18" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="30" cy="18" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="24" cy="24" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="18" cy="30" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="30" cy="30" r="2.2" fill={gStroke} stroke="none" />
    </>
  ),
  gossip: (
    <>
      <path d="M9 13h20a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H17l-6 5v-5H9a4 4 0 0 1-4-4v-8a4 4 0 0 1 4-4Z" fill={gFill} />
      <path d="M33 21h6a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-2v4l-4.5-4H24" />
      <path d="M13 19.5h12M13 24h8" />
    </>
  ),
  courtier: (
    <>
      <path d="M24 35 10 20a17 17 0 0 1 28 0L24 35Z" fill={gFill} />
      <path d="M24 35V14M24 35 16 16M24 35 32 16" strokeOpacity="0.72" />
      <circle cx="24" cy="36" r="2.4" fill={gStroke} stroke="none" />
    </>
  ),
  professor: (
    <>
      <path d="M19 9h10M21 9v8l-8.5 16.5a4 4 0 0 0 3.5 5.5h16a4 4 0 0 0 3.5-5.5L27 17V9" fill={gFill} />
      <path d="M15.5 29.5h17" />
      <circle cx="22" cy="34" r="1.6" fill={gStroke} stroke="none" />
      <circle cx="27.5" cy="33" r="1.3" fill={gStroke} stroke="none" />
    </>
  ),
  minstrel: (
    <>
      <path d="M14 10c2 8 1 22 4 28h12c3-6 2-20 4-28" />
      <path d="M12 10c4 3 20 3 24 0" strokeWidth="2.6" />
      <path d="M18 38h12M20 14v22M24 14.5v21.5M28 14v22" strokeOpacity="0.75" />
    </>
  ),
  tea_lady: (
    <>
      <path d="M14 21h18a8 8 0 0 1 0 16H14a8 8 0 0 1 0-16Z" fill={gFill} />
      <path d="M32 23c5-1 7 2 7 5s-2 6-7 5M14 25l-6-3M19 17h8" />
      <path d="M20 13c0-2 2-2.5 2-4.5M26 13c0-2 2-2.5 2-4.5" strokeOpacity="0.75" />
    </>
  ),
  pacifist: (
    <>
      <path d="M10 29c4-9 10-14 18-14 3.5 0 6.5 1.5 9 4-4 1-6.5 2.5-8 5 4.5.5 7 3 8.5 6.5-5.5 3-11 4.5-17.5 3.5-4.5-.7-7.5-2.5-10-5Z" fill={gFill} />
      <path d="M18 22c-3-4-7-7-10-7.5 1.5 4 4 7.5 7.5 10" />
      <circle cx="31" cy="19.5" r="1.5" fill={gStroke} stroke="none" />
    </>
  ),
  fool: (
    <>
      <path d="M11 33c1-9 5-16 13-16s12 7 13 16H11Z" fill={gFill} />
      <path d="M13 24c-2-7 1-12 5-13M24 17c0-5 2-8 5-9M35 24c2-7-1-12-5-13" />
      <circle cx="18" cy="11" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="29" cy="8.5" r="2.2" fill={gStroke} stroke="none" />
      <circle cx="30" cy="11" r="1.8" fill={gStroke} stroke="none" />
      <path d="M10 36h28" strokeWidth="2.6" />
    </>
  ),
  goon: (
    <>
      <circle cx="28" cy="18" r="8.5" fill={gFill} />
      <path d="M22 24 10 36" strokeWidth="3.2" />
      <path d="M28 6.5V9.5M36.5 18h3M34 12l2.2-2.2M34 24l2.2 2.2M22 12l-2.2-2.2" />
    </>
  ),
  lunatic: (
    <>
      <circle cx="24" cy="24" r="14" fill={gFill} />
      <path d="M21 11l4 7-5 6 4 6-3 7" strokeWidth="2.2" />
      <circle cx="17" cy="20" r="1.8" fill={gStroke} stroke="none" />
      <circle cx="31" cy="21" r="1.8" fill={gStroke} stroke="none" />
    </>
  ),
  tinker: (
    <>
      <circle cx="24" cy="24" r="9" fill={gFill} />
      <circle cx="24" cy="24" r="3.6" fill="#0e0b14" />
      <path d="M24 9v5M24 34v5M9 24h5M34 24h5M13.5 13.5l3.5 3.5M31 31l3.5 3.5M34.5 13.5 31 17M17 31l-3.5 3.5" strokeWidth="2.6" />
    </>
  ),
  moonchild: (
    <>
      <path d="M28 10a14 14 0 1 0 8 25.5A11 11 0 1 1 28 10Z" fill={gFill} />
      <path d="M32 16v7M28.5 19.5h7" />
      <circle cx="32" cy="19.5" r="1.5" fill={gStroke} stroke="none" />
    </>
  ),
  godfather: (
    <>
      <path d="M13 24 16.5 12h15L35 24H13Z" fill={gFill} />
      <path d="M7 24h34" strokeWidth="2.8" />
      <circle cx="24" cy="33.5" r="4.5" fill={gFill} />
      <path d="M24 29v9M20 33.5h8" strokeOpacity="0.7" />
    </>
  ),
  devils_advocate: (
    <>
      <path d="M24 11v27M16 38h16M11 17h26" strokeWidth="2.4" />
      <path d="M14 17l-4 10h8l-4-10ZM34 17l-4 10h8l-4-10Z" fill={gFill} />
      <path d="M19 11c-2-3-1-5 1-5M29 11c2-3 1-5-1-5" />
    </>
  ),
  assassin: (
    <>
      <path d="M35 9 16 28l4 4L39 13l-4-4Z" fill={gFill} />
      <path d="M13 25l10 10M16 32l-6 6" strokeWidth="2.6" />
      <path d="M34 30c2 2.8 2 5.4 0 6.8-2-1.4-2-4 0-6.8Z" fill={gStroke} stroke="none" />
    </>
  ),
  mastermind: (
    <>
      <path d="M12 12h24M24 8v10" strokeWidth="2.6" />
      <path d="M14 12l4 16M34 12l-4 16M24 18v12" strokeOpacity="0.7" />
      <circle cx="24" cy="33" r="5" fill={gFill} />
      <path d="M16 31l3 3M32 31l-3 3" />
    </>
  ),
  zombuul: (
    <>
      <path d="M12 38V21a12 12 0 0 1 24 0v17H12Z" fill={gFill} />
      <path d="M8 38h32" strokeWidth="2.6" />
      <path d="M20 20v12M24 18v14M28 20v12" strokeWidth="2.4" />
    </>
  ),
  pukka: (
    <>
      <path d="M13 33c0-7 6-9 11-9s11-3 11-9a7 7 0 0 0-14 0c0 4 4 6 8 7" strokeWidth="2.6" />
      <circle cx="24" cy="14" r="5.5" fill={gFill} />
      <path d="M22 18.5v4M26 18.5v4" />
      <circle cx="22.5" cy="13" r="1.2" fill={gStroke} stroke="none" />
      <circle cx="25.5" cy="13" r="1.2" fill={gStroke} stroke="none" />
    </>
  ),
  shabaloth: (
    <>
      <path d="M8 22c3-8 9.5-12 16-12s13 4 16 12c-3 9.5-9.5 14-16 14S11 31.5 8 22Z" fill={gFill} />
      <path d="M12 20l4 5 4-5 4 6 4-6 4 5 4-5" />
      <path d="M14 29l4-4 6 5 6-5 4 4" />
    </>
  ),
  po: (
    <>
      <path d="M24 9c5 6 5 11 0 15-5-4-5-9 0-15Z" fill={gFill} />
      <path d="M13 21c4 5 4 10 0 14-4-4-4-9 0-14Z" fill={gFill} />
      <path d="M35 21c4 5 4 10 0 14-4-4-4-9 0-14Z" fill={gFill} />
      <path d="M11 39h26" strokeOpacity="0.65" />
    </>
  ),

  // ===== 《梦殒春宵》(S&V) 25 角色 =====
  clockmaker: (
    <>
      <circle cx="24" cy="24" r="14" fill={gFill} />
      <circle cx="24" cy="24" r="2.2" fill={gStroke} stroke="none" />
      <path d="M24 24V15M24 24l6.5 4" strokeWidth="2.6" />
      <path d="M24 10v2.5M24 35.5V38M10 24h2.5M35.5 24H38" strokeOpacity="0.72" />
    </>
  ),
  dreamer: (
    <>
      <path d="M12 31h24a6 6 0 0 0 1-11.9 9 9 0 0 0-17.2-2.2A6.5 6.5 0 0 0 12 31Z" fill={gFill} />
      <path d="M24 19v6M21 22h6" />
      <circle cx="16" cy="36.5" r="2" fill={gFill} />
      <circle cx="22" cy="39" r="1.4" fill={gStroke} stroke="none" />
    </>
  ),
  snake_charmer: (
    <>
      <path d="M10 14l26 7" strokeWidth="2.8" />
      <path d="M15 38c0-6 5-7 9-7s8-2 8-7c0-3-2.5-5-5.5-5s-5 2-5 4.5" strokeWidth="2.4" />
      <circle cx="21" cy="24" r="3" fill={gFill} />
      <path d="M24 38h10" strokeOpacity="0.65" />
    </>
  ),
  mathematician: (
    <>
      <path d="M24 9 11 38M24 9l13 29" strokeWidth="2.6" />
      <circle cx="24" cy="11" r="3" fill={gFill} />
      <path d="M14 29c6.5 3.5 13.5 3.5 20 0" />
      <path d="M24 14v9" strokeOpacity="0.7" />
    </>
  ),
  flowergirl: (
    <>
      <circle cx="24" cy="19" r="4.2" fill={gFill} />
      <circle cx="24" cy="11.5" r="3.5" fill={gFill} />
      <circle cx="31" cy="16.5" r="3.5" fill={gFill} />
      <circle cx="28.5" cy="24.5" r="3.5" fill={gFill} />
      <circle cx="19.5" cy="24.5" r="3.5" fill={gFill} />
      <circle cx="17" cy="16.5" r="3.5" fill={gFill} />
      <path d="M24 27v12M24 33c4-1 6.5-3 7.5-5.5" />
    </>
  ),
  town_crier: (
    <>
      <path d="M24 12a9 9 0 0 0-9 9v8l-3 3.5h24L33 29v-8a9 9 0 0 0-9-9Z" fill={gFill} />
      <path d="M21 32.5a3 3 0 0 0 6 0M24 8v4" />
      <path d="M9 17c-2 2.5-2 6 0 8.5M39 17c2 2.5 2 6 0 8.5" strokeOpacity="0.75" />
    </>
  ),
  oracle: (
    <>
      <path d="M24 9 40 37H8L24 9Z" fill={gFill} />
      <path d="M16 27c2.5-3.6 5.2-5.2 8-5.2s5.5 1.6 8 5.2c-2.5 3.6-5.2 5.2-8 5.2s-5.5-1.6-8-5.2Z" fill="#0e0b14" />
      <circle cx="24" cy="27" r="2.2" fill={gStroke} stroke="none" />
    </>
  ),
  savant: (
    <>
      <path d="M12 11h18a4 4 0 0 1 0 8H12v18h20a4 4 0 0 0 0-8H12" fill={gFill} />
      <path d="M17 23h12M17 28h9" />
      <circle cx="35" cy="15" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  seamstress: (
    <>
      <circle cx="15" cy="34" r="4.5" fill={gFill} />
      <circle cx="33" cy="34" r="4.5" fill={gFill} />
      <path d="M18 30.5 33 10M30 30.5 15 10" strokeWidth="2.5" />
      <circle cx="24" cy="21.5" r="1.8" fill={gStroke} stroke="none" />
    </>
  ),
  philosopher: (
    <>
      <path d="M13 9h22M13 39h22" strokeWidth="2.8" />
      <path d="M16 9c0 8 8 11 8 15s-8 7-8 15h16c0-8-8-11-8-15s8-7 8-15H16Z" fill={gFill} />
      <path d="M20 35h8" />
    </>
  ),
  artist: (
    <>
      <path d="M24 10a14 14 0 1 0 12 21c2-3-1-6-4-6h-2a3 3 0 0 1-3-3c0-3 4-4 6-6a14 14 0 0 0-9-6Z" fill={gFill} />
      <circle cx="17" cy="20" r="2" fill={gStroke} stroke="none" />
      <circle cx="23" cy="16" r="2" fill={gStroke} stroke="none" />
      <circle cx="16" cy="27" r="2" fill={gStroke} stroke="none" />
      <circle cx="21" cy="32" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  juggler: (
    <>
      <circle cx="24" cy="12" r="4" fill={gFill} />
      <circle cx="12.5" cy="26" r="4" fill={gFill} />
      <circle cx="35.5" cy="26" r="4" fill={gFill} />
      <path d="M15 21c2-5 5-7 6-8M33 21c-2-5-5-7-6-8M16 32c5 4 11 4 16 0" strokeDasharray="3 3" strokeOpacity="0.72" />
    </>
  ),
  sage: (
    <>
      <path d="M13 18c0-5 5-9 11-9s11 4 11 9v10c0 5-5 10-11 11-6-1-11-6-11-11V18Z" fill={gFill} />
      <circle cx="19" cy="20" r="3" />
      <circle cx="29" cy="20" r="3" />
      <path d="M22 25l2 3 2-3M16 12l3 3M32 12l-3 3" />
    </>
  ),
  mutant: (
    <>
      <path d="M11 13c4-2 9-2 13 0v22c-4 3-9 2-13-2V13Z" fill={gFill} />
      <path d="M24 13c4-2 9-2 13 0v20c-4 4-9 5-13 2V13Z" />
      <circle cx="17.5" cy="21" r="1.8" fill={gStroke} stroke="none" />
      <path d="M28 21h4M15.5 28c2 2 4.5 2 6.5 0M26 29c2-2 4.5-2 6.5 0" />
    </>
  ),
  sweetheart: (
    <>
      <path d="M24 38 11.5 25.5a8.2 8.2 0 0 1 11.6-11.6L24 15l.9-1.1a8.2 8.2 0 0 1 11.6 11.6L24 38Z" fill={gFill} />
      <path d="M24 15l-3 7 4 4-2 7" strokeWidth="2.2" />
    </>
  ),
  barber: (
    <>
      <path d="M12 13 33 23l-3 5-21-10 3-5Z" fill={gFill} />
      <path d="M33 23 14 37l-3-3 19-14" strokeWidth="2.4" />
      <circle cx="31.5" cy="25" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  klutz: (
    <>
      <path d="M13 31c4 5 18 5 22 0l-5-16H18l-5 16Z" fill={gFill} />
      <path d="M17 11l3 3M31 11l-3 3M24 8v4" />
      <path d="M10 36c6 3 22 3 28 0" strokeOpacity="0.65" />
    </>
  ),
  evil_twin: (
    <>
      <circle cx="17" cy="19" r="6" fill={gFill} />
      <circle cx="31" cy="19" r="6" fill={gFill} />
      <path d="M9 36c1-6 4-9 8-9s7 3 8 9M23 36c1-6 4-9 8-9s7 3 8 9" />
      <path d="M24 8v32" strokeDasharray="2.5 3" strokeOpacity="0.7" />
    </>
  ),
  witch: (
    <>
      <path d="M24 8 13 31h22L24 8Z" fill={gFill} />
      <path d="M7 31c6 4 28 4 34 0" strokeWidth="2.8" />
      <path d="M16.5 24.5h15" />
      <circle cx="24" cy="24.5" r="2" fill={gStroke} stroke="none" />
    </>
  ),
  cerenovus: (
    <>
      <circle cx="24" cy="24" r="14" fill={gFill} />
      <path d="M24 24a2.5 2.5 0 0 1 2.5 2.5A5 5 0 0 1 21 31a8 8 0 0 1-7-8 10.5 10.5 0 0 1 11-10 12 12 0 0 1 11 11" />
      <circle cx="24" cy="24" r="1.8" fill={gStroke} stroke="none" />
    </>
  ),
  pit_hag: (
    <>
      <path d="M11 21h26l-2.5 12a9 9 0 0 1-9 7h-3a9 9 0 0 1-9-7L11 21Z" fill={gFill} />
      <path d="M9 21h30M15 39l-2 2M33 39l2 2" strokeWidth="2.6" />
      <circle cx="19" cy="14" r="2.2" fill={gFill} />
      <circle cx="26" cy="11" r="3" fill={gFill} />
      <circle cx="31" cy="15.5" r="1.8" fill={gStroke} stroke="none" />
    </>
  ),
  fang_gu: (
    <>
      <path d="M24 10c-8 0-12 6-12 14v13l4-3 4 3 4-3 4 3 4-3 4 3V24c0-8-4-14-12-14Z" fill={gFill} />
      <circle cx="19.5" cy="22" r="2.2" fill="#0e0b14" />
      <circle cx="28.5" cy="22" r="2.2" fill="#0e0b14" />
      <path d="M18 11 14 7M30 11l4-4" />
    </>
  ),
  vigormortis: (
    <>
      <path d="M14 21a10 10 0 0 1 20 0v6l-4 3v5H18v-5l-4-3v-6Z" fill={gFill} />
      <circle cx="20" cy="22" r="2.5" fill="#0e0b14" />
      <circle cx="28" cy="22" r="2.5" fill="#0e0b14" />
      <path d="M21 31v4M24 31v4M27 31v4M12 10l4 4M36 10l-4 4" />
    </>
  ),
  no_dashii: (
    <>
      <circle cx="24" cy="18" r="9" fill={gFill} />
      <circle cx="20.5" cy="18" r="1.8" fill="#0e0b14" />
      <circle cx="27.5" cy="18" r="1.8" fill="#0e0b14" />
      <path d="M16 25c-4 3-6 7-5 12M21 27c-1 5-1 8 0 12M27 27c1 5 1 8 0 12M32 25c4 3 6 7 5 12" strokeWidth="2.3" />
    </>
  ),
  vortox: (
    <>
      <path d="M24 24c4-4 11-2 12 4s-5 11-12 11c-9 0-15-7-15-15C9 14 16 8 25 8c7 0 13 4 15 10" strokeWidth="2.5" />
      <path d="M24 24c-4 4-10 2-10-3s4-8 10-8c6 0 10 4 10 10" strokeOpacity="0.8" />
      <circle cx="24" cy="24" r="3.5" fill={gFill} />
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
