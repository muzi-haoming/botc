import { useEffect, useRef, useState } from 'react'

// 陪伴角色。
// 防偷看是第一原则：平时每个玩家的角色都裹着同一件灰紫斗篷、提着同一盏灯（veiled），所有人看起来一模一样，只表现状态
// （睡着 / 醒着 / 举手 / 变成幽灵）；只有在已经私密的时刻（按住身份卡、夜里轮到你、收到信息、游戏结束）才揭开斗篷。
// 斗篷状态下 DOM 里不放任何角色信息。
// 揭开后的 22 个角色各有自己的造型（身形、发型、服装、手里的道具），全部是这里手绘的原创 SVG。
// 画布 120×140，脚底在 y≈132；阵营色用在主服装上，一眼能看出阵营。

const INK = '#14111c'
const TEAM = {
  townsfolk: { m: '#3d72ad', d: '#26507f' },
  outsider: { m: '#2f8a7d', d: '#1e5f56' },
  minion: { m: '#b35a2f', d: '#7c3a1c' },
  demon: { m: '#a3283a', d: '#6d1626' },
  storyteller: { m: '#4a3a6e', d: '#2e2448' },
}
const S = { stroke: INK, strokeWidth: 1.3, strokeLinejoin: 'round' }
const GOLD = '#e6b860'

// 脸：眼睛（会眨）、闭眼、腮红、三种嘴（平常 / 开心 / 难过，按状态切换）
function Face({ x = 60, y = 50, r = 14, skin = '#f3dcc0', eyes = 'round', blush = true, lips }) {
  const ey = eyes === 'sleepy' ? y + 1 : y
  const eye = (cx) => eyes === 'narrow' ? <path d={`M${cx - 2.6} ${ey}q2.6 -1.6 5.2 0`} fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
    : eyes === 'sly' ? <path d={`M${cx - 2.6} ${ey + .6}q2.6 -2.6 5.2 -.6`} fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      : <ellipse cx={cx} cy={ey} rx="2.2" ry={eyes === 'sleepy' ? 1.3 : 2.9} />
  const m = lips || '#8a5a4a'
  return (
    <g className="c-head">
      <circle cx={x} cy={y} r={r} fill={skin} {...S} />
      <g className="c-eyes">{eye(x - 5.5)}{eye(x + 5.5)}</g>
      <path className="c-closed" d={`M${x - 8} ${y + 1}q2.5 2 5 0 M${x + 3} ${y + 1}q2.5 2 5 0`} />
      {blush && <><ellipse className="c-blush" cx={x - 8.5} cy={y + 5} rx="2.6" ry="1.4" /><ellipse className="c-blush" cx={x + 8.5} cy={y + 5} rx="2.6" ry="1.4" /></>}
      <g fill="none" stroke={m} strokeWidth={lips ? 2.2 : 1.4} strokeLinecap="round">
        <path className="f-mouth n" d={`M${x - 3} ${y + 6.5}q3 2 6 0`} />
        <path className="f-mouth h" d={`M${x - 3.5} ${y + 6}q3.5 4 7 0`} />
        <path className="f-mouth s" d={`M${x - 3} ${y + 8.5}q3 -2.5 6 0`} />
      </g>
    </g>
  )
}
const Hand = ({ x, y, skin = '#f3dcc0' }) => <circle cx={x} cy={y} r="5" fill={skin} {...S} />
const Shadow = () => <ellipse className="c-shadow" cx="60" cy="133" rx="30" ry="5" />
const LongHair = ({ c, y = 50 }) => <path d={`M43 ${y}c0-15 7-21 17-21s17 6 17 21v24c-3 3-8 3-10 0V${y + 2}H53v22c-2 3-7 3-10 0Z`} fill={c} {...S} />

// 每个角色的画法：p = 阵营配色
const ART = {
  washerwoman: (p) => <>
    <path d="M60 64c-21 0-31 15-31 36 0 18 8 31 31 31s31-13 31-31c0-21-10-36-31-36Z" fill={p.m} {...S} />
    <path d="M46 76h28l3 40c-6 6-28 6-34 0Z" fill="#f1ebdf" {...S} />
    <Face skin="#f0d2b4" />
    <path d="M44 47c0-12 7-19 16-19s16 7 16 19c-4-5-9-7-16-7s-12 2-16 7Z" fill="#d8574d" {...S} /><circle cx="77" cy="45" r="3" fill="#d8574d" {...S} />
    <g className="c-prop pr-bob">
      <path d="M38 104c4-9 11-7 15-3 4-6 13-6 20 3Z" fill="#fbf8f1" {...S} />
      <path d="M36 104h48l-6 20H42Z" fill="#b98a4e" {...S} /><path d="M41 111h38 M43 117h34" stroke="#7d5a2c" strokeWidth="1.2" />
      <Hand x={37} y={106} skin="#f0d2b4" /><Hand x={83} y={106} skin="#f0d2b4" />
    </g>
  </>,
  librarian: (p) => <>
    <path d="M42 70q18-9 36 0l8 62H34Z" fill={p.m} {...S} />
    <path d="M51 67l9 9 9-9" fill="#f1ebdf" {...S} />
    <circle cx="60" cy="31" r="6" fill="#b9b4c4" {...S} />
    <Face />
    <path d="M45 49c0-10 6-16 15-16s15 6 15 16c-2-6-8-9-15-9s-13 3-15 9Z" fill="#b9b4c4" {...S} />
    <g fill="none" stroke={GOLD} strokeWidth="1.6"><circle cx="54.5" cy="50" r="4.4" /><circle cx="65.5" cy="50" r="4.4" /><path d="M58.9 50h2.2" /></g>
    <g className="c-prop">
      <path d="M60 92c-7-4-14-4-20-1v17c6-3 13-3 20 1Z" fill="#f4efe2" {...S} />
      <path d="M60 92c7-4 14-4 20-1v17c-6-3-13-3-20 1Z" fill="#f4efe2" {...S} />
      <path className="c-page" d="M60 92c5-3 10-4 15-3v17c-5-1-10 0-15 3Z" fill="#fffaf0" {...S} />
      <Hand x={40} y={102} /><Hand x={80} y={102} />
    </g>
  </>,
  investigator: (p) => <>
    <path d="M60 64l-19 6-8 61h54l-8-61Z" fill={p.m} {...S} /><path d="M60 64v67 M42 100h36" stroke={p.d} strokeWidth="2" />
    <Face skin="#e8c39e" />
    <path d="M42 47c0-12 8-19 18-19s18 7 18 19Z" fill="#a07d4f" {...S} /><path d="M36 47h48" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /><path d="M47 38h26 M45 43h30" stroke="#7d5a2c" />
    <Hand x={37} y={102} skin="#e8c39e" />
    <g className="c-prop pr-glint">
      <path d="M84 98 75 62" stroke="#5a3a24" strokeWidth="4" strokeLinecap="round" />
      <circle cx="71" cy="51" r="10" fill="rgba(190,225,255,.28)" stroke="#c9a14a" strokeWidth="2.8" />
      <path className="c-shine" d="M65 46a7 7 0 0 1 6-3" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <Hand x={84} y={99} skin="#e8c39e" />
    </g>
  </>,
  chef: (p) => <>
    <path d="M60 64c-21 0-31 15-31 36 0 18 8 31 31 31s31-13 31-31c0-21-10-36-31-36Z" fill="#f4efe6" {...S} />
    <path d="M50 66l10 10 10-10Z" fill={p.m} {...S} /><g fill={p.d}><circle cx="54" cy="88" r="1.6" /><circle cx="54" cy="98" r="1.6" /><circle cx="66" cy="88" r="1.6" /><circle cx="66" cy="98" r="1.6" /></g>
    <Face skin="#e9bf98" />
    <path d="M53 57.5q3.5-3.5 7 0 3.5-3.5 7 0-3.5 3-7 1-3.5 2-7-1Z" fill="#5a3a24" />
    <path d="M46 40v-8c-8-1-9-13 0-14 2-8 15-9 17-1 9-3 13 9 4 14v9Z" fill="#fff" {...S} /><rect x="46" y="35" width="21" height="5" fill={p.m} {...S} />
    <Hand x={36} y={102} skin="#e9bf98" />
    <g className="c-prop pr-stir">
      <path d="M84 102 95 70" stroke="#9aa0ad" strokeWidth="3.2" strokeLinecap="round" /><circle cx="96" cy="67" r="4.5" fill="#9aa0ad" {...S} />
      <g className="c-steam" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round"><path d="M93 58c-2-3 2-5 0-8" /><path d="M99 56c-2-3 2-5 0-8" /></g>
      <Hand x={84} y={102} skin="#e9bf98" />
    </g>
  </>,
  empath: (p) => <>
    <path d="M60 64c-14 0-22 10-24 26l-10 41h68l-10-41c-2-16-10-26-24-26Z" fill={p.m} {...S} />
    <LongHair c="#6b4a3a" />
    <Face />
    <path d="M46 46c2-9 7-13 14-13s12 4 14 13c-5-4-9-5-14-5s-9 1-14 5Z" fill="#6b4a3a" />
    <g className="c-prop pr-pulse">
      <circle cx="60" cy="93" r="13" fill="#f07a8a" opacity=".22" className="c-aura" />
      <path d="M60 102s-9-5.5-9-11.5a4.6 4.6 0 0 1 9-2 4.6 4.6 0 0 1 9 2c0 6-9 11.5-9 11.5Z" fill="#f07a8a" {...S} />
    </g>
    <Hand x={50} y={98} /><Hand x={70} y={98} />
  </>,
  fortune_teller: (p) => <>
    <path d="M60 64c-14 0-22 10-24 26l-10 41h68l-10-41c-2-16-10-26-24-26Z" fill={p.m} {...S} />
    <g fill={GOLD}><circle cx="44" cy="112" r="1.4" /><circle cx="76" cy="104" r="1.4" /><circle cx="70" cy="122" r="1.1" /><circle cx="50" cy="96" r="1.1" /></g>
    <Face skin="#d9a77f" />
    <path d="M43 51c0-14 8-21 17-21s17 7 17 21l3 9c-6-5-12-7-20-7s-14 2-20 7Z" fill="#6d3f8f" {...S} />
    <g fill={GOLD} {...S} strokeWidth=".8"><circle cx="48" cy="44" r="2" /><circle cx="54" cy="41" r="2" /><circle cx="60" cy="40" r="2" /><circle cx="66" cy="41" r="2" /><circle cx="72" cy="44" r="2" /></g>
    <g className="c-prop">
      <circle cx="60" cy="100" r="17" fill="#b9a7ff" opacity=".18" className="c-aura" />
      <circle cx="60" cy="100" r="11" fill="#cfc4ff" fillOpacity=".55" {...S} />
      <path className="c-swirl" d="M54 100c0-4 4-6 7-4s1 7-3 5" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M51 110h18l3 6H48Z" fill={GOLD} {...S} />
    </g>
    <Hand x={47} y={106} skin="#d9a77f" /><Hand x={73} y={106} skin="#d9a77f" />
  </>,
  undertaker: (p) => <>
    <path d="M47 110h10v22H47Z M63 110h10v22H63Z" fill="#1d1a24" {...S} />
    <path d="M48 65h24l5 47H43Z" fill="#2a2533" {...S} /><path d="M57 65l3 18 3-18Z" fill={p.m} {...S} />
    <g className="c-prop pr-lean">
      <path d="M33 72l-3 52" stroke="#7a5a3a" strokeWidth="3.2" strokeLinecap="round" /><path d="M25 120h11l-1 12c-3 3-6 3-9 0Z" fill="#9aa0ad" {...S} />
      <Hand x={33} y={96} skin="#e3dde6" />
    </g>
    <Face skin="#e3dde6" eyes="narrow" blush={false} r={13} />
    <rect x="48" y="16" width="24" height="24" rx="1.5" fill="#1d1a24" {...S} /><rect x="48" y="33" width="24" height="4" fill={p.m} /><ellipse cx="60" cy="40" rx="19" ry="3.6" fill="#1d1a24" {...S} />
    <Hand x={82} y={102} skin="#e3dde6" />
  </>,
  monk: (p) => <>
    <path d="M42 70q18-9 36 0l8 62H34Z" fill={p.m} {...S} />
    <path d="M43 68c5 8 29 8 34 0" fill={p.d} {...S} /><path d="M44 104h32" stroke="#d9c08a" strokeWidth="3" /><path d="M66 104v14" stroke="#d9c08a" strokeWidth="2.5" />
    <ellipse className="c-halo" cx="60" cy="31" rx="15" ry="3.8" fill="none" stroke="#f2cf7c" strokeWidth="2.4" />
    <Face skin="#e8c39e" />
    <path d="M46 47c2-7 7-11 14-11s12 4 14 11c-3-2-8-4-14-4s-11 2-14 4Z" fill="#7a5a3a" />
    <g className="c-prop pr-beads" fill="#8a5a3a" {...S} strokeWidth=".8">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={52 + i * 2.67} cy={101 + Math.sin(i / 6 * Math.PI) * 9} r="2" />)}
    </g>
    <Hand x={57} y={92} skin="#e8c39e" /><Hand x={63} y={92} skin="#e8c39e" />
  </>,
  ravenkeeper: (p) => <>
    <path d="M60 64l-19 6-8 61h54l-8-61Z" fill={p.m} {...S} />
    <path d="M42 70l4 8 4-6 4 8 6-7 6 7 4-8 4 6 4-8-18-6Z" fill="#1d1a24" {...S} />
    <Face skin="#f0d2b4" />
    <path d="M45 49c0-11 7-17 15-17s15 6 15 17c-3-4-6-6-9-6l-3 3-3-3c-5 0-10 2-15 6Z" fill="#2a2230" {...S} />
    <Hand x={38} y={102} skin="#f0d2b4" />
    <path d="M77 88 90 66" stroke={p.m} strokeWidth="8" strokeLinecap="round" /><path d="M77 88 90 66" stroke={INK} strokeWidth="1.3" fill="none" opacity=".4" />
    <Hand x={90} y={64} skin="#f0d2b4" />
    <g className="c-prop pr-perch">
      <path d="M80 60c1-8 8-12 15-10l8-4-3 8c1 6-4 10-11 10-4 0-7-1-9-4Z" fill="#1d1a24" {...S} />
      <path d="M84 58c4 2 8 1 10-2" stroke="#3a3446" strokeWidth="1.4" fill="none" />
      <circle cx="97" cy="52" r="1.3" fill={GOLD} />
    </g>
  </>,
  virgin: (p) => <>
    <path d="M60 64c-14 0-22 10-24 26l-10 41h68l-10-41c-2-16-10-26-24-26Z" fill="#ece6f2" {...S} />
    <path d="M47 72l28 30" stroke={p.m} strokeWidth="5" /><path d="M30 127c20 5 40 5 60 0" stroke={p.m} strokeWidth="3" fill="none" />
    <LongHair c="#e2c27a" />
    <Face skin="#f6e2cf" />
    <path d="M46 46c2-9 7-13 14-13s12 4 14 13c-5-4-9-5-14-5s-9 1-14 5Z" fill="#e2c27a" />
    <g fill="#fff" {...S} strokeWidth=".8"><circle cx="47" cy="40" r="2.8" /><circle cx="53" cy="36" r="2.8" /><circle cx="60" cy="35" r="2.8" /><circle cx="67" cy="36" r="2.8" /><circle cx="73" cy="40" r="2.8" /></g>
    <Hand x={44} y={102} skin="#f6e2cf" />
    <g className="c-prop pr-sway">
      <path d="M79 106l6-30" stroke="#4d8a46" strokeWidth="2" /><path d="M82 92c4-3 7-2 8 0-3 2-6 2-8 0Z" fill="#4d8a46" />
      <path d="M85 74c-5-1-8-5-7-9 3 0 6 2 7 4 1-3 4-5 7-5 0 5-3 9-7 10Z" fill="#fff" {...S} />
      <Hand x={79} y={106} skin="#f6e2cf" />
    </g>
  </>,
  slayer: (p) => <>
    <path d="M43 66l-11 65h56l-11-65Z" fill={p.m} {...S} />
    <path d="M46 66h28l4 42H42Z" fill="#6b5a42" {...S} /><path d="M44 96h32" stroke="#3e3428" strokeWidth="3" />
    <Face skin="#e8c39e" />
    <path d="M41 46c2-11 9-15 19-15s17 4 19 15Z" fill="#3e3428" {...S} />
    <path className="c-feather" d="M74 38c8-10 18-12 22-10-4 2-10 8-14 14Z" fill="#c23a48" {...S} />
    <g className="c-prop pr-aim">
      <path d="M42 94h40" stroke="#7a5a3a" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M76 82q10 12 0 24" stroke="#9aa0ad" strokeWidth="2.6" fill="none" /><path d="M76 82 76 106" stroke="#d8d2c4" strokeWidth=".9" />
      <path d="M58 94h30l-3-2.5M88 94l-3 2.5" stroke={INK} strokeWidth="1.3" fill="none" />
      <Hand x={48} y={96} skin="#e8c39e" /><Hand x={70} y={96} skin="#e8c39e" />
    </g>
  </>,
  soldier: (p) => <>
    <path d="M46 116h10v16H46Z M64 116h10v16H64Z" fill="#5a5f6e" {...S} />
    <path d="M44 66h32l3 36H41Z" fill="#9aa3b5" {...S} /><path d="M41 102h38l3 15H38Z" fill={p.m} {...S} /><path d="M60 70v30" stroke="#c9cfdb" strokeWidth="2" />
    <Face skin="#e8c39e" />
    <path d="M43 51c0-14 8-21 17-21s17 7 17 21Z" fill="#9aa3b5" {...S} /><path d="M60 30v21" stroke="#c9cfdb" strokeWidth="2.5" />
    <path className="c-plume" d="M58 30c-3-9 4-14 12-13-4 3-6 8-6 13Z" fill="#c23a48" {...S} />
    <path d="M86 132V36" stroke="#7a5a3a" strokeWidth="2.6" /><path d="M86 26l5 11h-10Z" fill="#c9cfdb" {...S} /><Hand x={86} y={98} skin="#e8c39e" />
    <g className="c-prop pr-glint">
      <path d="M26 82h24v15c0 11-7 16-12 19-5-3-12-8-12-19Z" fill={p.m} stroke={GOLD} strokeWidth="2" />
      <path d="M38 87v22 M30 96h16" stroke={GOLD} strokeWidth="2.2" />
      <path className="c-shine" d="M30 86l5 0" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  </>,
  mayor: (p) => <>
    <path d="M60 64c-21 0-31 15-31 36 0 18 8 31 31 31s31-13 31-31c0-21-10-36-31-36Z" fill={p.m} {...S} />
    <path d="M53 65l7 16 7-16Z" fill="#f1ebdf" {...S} /><path d="M42 72 76 118" stroke={GOLD} strokeWidth="5" /><circle cx="60" cy="96" r="5" fill={GOLD} {...S} />
    <Face skin="#f0d2b4" />
    <path d="M44 50c-2-6 0-10 3-11 M76 50c2-6 0-10-3-11" stroke="#c9c4cf" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M53 57.5q3.5-3 7-.5 3.5-2.5 7 .5-3.5 3.5-7 1.5-3.5 2-7-1.5Z" fill="#c9c4cf" {...S} strokeWidth=".8" />
    <path d="M36 42c6-9 15-13 24-13s18 4 24 13c-8-3-15-4-24-4s-16 1-24 4Z" fill="#1d1a24" {...S} /><circle cx="60" cy="33" r="3" fill="#c23a48" {...S} />
    <Hand x={36} y={102} skin="#f0d2b4" />
    <g className="c-prop pr-bob">
      <rect x="78" y="88" width="10" height="22" rx="3" fill="#f4efe2" {...S} transform="rotate(-18 83 99)" />
      <Hand x={84} y={102} skin="#f0d2b4" />
    </g>
  </>,
  butler: (p) => <>
    <path d="M47 110h10v22H47Z M63 110h10v22H63Z" fill="#1d1a24" {...S} />
    <path d="M46 66h28l4 46H42Z" fill="#1d1a24" {...S} /><path d="M54 66l6 30 6-30Z" fill="#fff" {...S} />
    <path d="M52 68l8 3 8-3v6l-8-3-8 3Z" fill={p.m} {...S} />
    <Face skin="#f3dcc0" eyes="narrow" />
    <path d="M45 48c0-11 7-17 15-17s15 6 15 17c-4-6-10-8-16-8s-10 2-14 8Z" fill="#3a2e26" {...S} /><path d="M53 33c1 3 1 5 0 7" stroke="#6a5a4e" strokeWidth="1.2" />
    <Hand x={38} y={102} skin="#f3dcc0" />
    <g className="c-prop pr-tray">
      <ellipse cx="88" cy="75" rx="15" ry="3" fill="#c9cfdb" {...S} />
      <path d="M77 74c0-8 5-12 11-12s11 4 11 12Z" fill="#dfe3ec" {...S} /><circle cx="88" cy="61" r="1.8" fill="#c9cfdb" {...S} />
      <Hand x={88} y={80} skin="#f3dcc0" />
    </g>
  </>,
  drunk: (p) => <>
    <path d="M60 64c-20 0-29 14-29 34 0 18 8 33 29 33s29-15 29-33c0-20-9-34-29-34Z" fill={p.m} {...S} />
    <path d="M44 110l9-4 3 8-9 3Z" fill={p.d} {...S} /><path d="M51 66l9 8 9-8" fill="#e9e2d0" {...S} />
    <Face skin="#efc9a8" eyes="sleepy" />
    <circle cx="60" cy="54" r="2.8" fill="#e0716b" />
    <path d="M45 44l-3-7 7 3 1-8 5 6 4-8 3 8 5-6 1 8 7-3-3 7c-5-3-9-4-14-4s-9 1-13 4Z" fill="#7a5a3a" {...S} />
    <Hand x={36} y={100} skin="#efc9a8" />
    <g className="c-prop pr-slosh">
      <rect x="78" y="90" width="15" height="18" rx="2.5" fill="#d9a441" {...S} /><path d="M93 94h3a3.5 3.5 0 0 1 0 8h-3" fill="none" {...S} strokeWidth="2.4" />
      <path d="M77 91c0-4 3-5 5-4 1-2 4-2 5 0 2-1 5 0 5 3Z" fill="#fff" {...S} />
      <Hand x={81} y={104} skin="#efc9a8" />
    </g>
    <g className="c-hic" fill="none" stroke="#fff" strokeOpacity=".7"><circle cx="76" cy="44" r="2" /><circle cx="81" cy="38" r="1.4" /></g>
  </>,
  recluse: (p) => <>
    <path d="M60 32c-20 0-30 18-32 46-1 18-6 34-10 53l8-5 7 5 7-5 7 5 7-5 6 5 6-5 7 5 7-5 7 5 8-5c-4-19-9-35-10-53-2-28-12-46-32-46Z" fill={p.m} {...S} />
    <circle cx="60" cy="60" r="15" fill="#120f18" />
    <Face y={61} r={11} skin="#d9cbbd" blush={false} />
    <path d="M48 86c4-3 8-3 12 0" stroke={p.d} strokeWidth="2" fill="none" />
    <Hand x={34} y={104} skin="#d9cbbd" />
    <Lantern />
    <Hand x={88} y={99} skin="#d9cbbd" />
  </>,
  saint: (p) => <>
    <path d="M42 70q18-9 36 0l8 62H34Z" fill="#f2eef7" {...S} />
    <path d="M35 125c17 4 33 4 50 0" stroke={p.m} strokeWidth="4" fill="none" /><path d="M60 72v52" stroke={p.m} strokeWidth="2.5" />
    <ellipse className="c-halo" cx="60" cy="31" rx="15" ry="3.8" fill="none" stroke="#f2cf7c" strokeWidth="2.4" />
    <Face skin="#f6e2cf" />
    <path d="M45 48c1-10 7-15 15-15s14 5 15 15c-4-5-9-7-15-7s-11 2-15 7Z" fill="#e8d7a8" {...S} />
    <Hand x={38} y={102} skin="#f6e2cf" />
    <g className="c-prop">
      <path d="M78 70c6 0 10-3 12-7 1 4 4 6 9 6-2 5-7 7-12 7l-4 4v-5c-3-1-5-3-5-5Z" fill="#fff" {...S} />
      <path className="c-wing" d="M86 66c-2-6 1-11 6-12 0 5-2 9-6 12Z" fill="#f4f1ff" {...S} />
      <Hand x={84} y={82} skin="#f6e2cf" />
    </g>
  </>,
  poisoner: (p) => <>
    <path d="M60 30c-20 0-30 18-32 46-1 18-5 36-9 55h82c-4-19-8-37-9-55-2-28-12-46-32-46Z" fill={p.m} {...S} />
    <circle cx="60" cy="57" r="16" fill="#120f18" />
    <Face y={58} r={13} skin="#d9cdb0" eyes="sly" blush={false} />
    <Hand x={36} y={104} skin="#d9cdb0" />
    <g className="c-prop">
      <path d="M81 66h8v7l6 12a4 4 0 0 1-4 6H79a4 4 0 0 1-4-6l6-12Z" fill="rgba(140,210,100,.75)" {...S} /><rect x="80" y="62" width="10" height="4" rx="1" fill="#7a5a3a" {...S} />
      <g className="c-bubbles"><circle cx="84" cy="80" r="1.6" /><circle cx="87" cy="74" r="1.2" /><circle cx="83" cy="70" r="1" /></g>
      <Hand x={85} y={93} skin="#d9cdb0" />
    </g>
  </>,
  spy: (p) => <>
    <path d="M60 64l-19 6-8 61h54l-8-61Z" fill="#3a3442" {...S} /><path d="M42 72l-6-14 14 9Z M78 72l6-14-14 9Z" fill="#3a3442" {...S} />
    <path d="M60 70v61" stroke={p.m} strokeWidth="2.5" />
    <Face skin="#e8c39e" blush={false} />
    <path d="M44 51c4-4 9-4 16-2 7-2 12-2 16 2-1 4-5 6-9 5-2-1-4-2-7-2s-5 1-7 2c-4 1-8-1-9-5Z" fill="#1d1a24" />
    <g className="c-eyes" fill="#fff"><circle cx="54.5" cy="51" r="1.4" /><circle cx="65.5" cy="51" r="1.4" /></g>
    <path d="M34 42c6-3 16-4 26-4s20 1 26 4c-4 2-14 3-26 3s-22-1-26-3Z" fill="#2a2530" {...S} /><path d="M46 40c0-8 6-12 14-12s14 4 14 12Z" fill="#2a2530" {...S} /><path d="M46 37h28" stroke={p.m} strokeWidth="3" />
    <Hand x={38} y={102} skin="#e8c39e" />
    <g className="c-prop pr-scan">
      <path d="M84 92 98 70" stroke="#c9a14a" strokeWidth="6" strokeLinecap="round" /><path d="M93 78 100 66" stroke="#e6c46a" strokeWidth="8" strokeLinecap="round" />
      <Hand x={84} y={93} skin="#e8c39e" />
    </g>
  </>,
  scarlet_woman: (p) => <>
    <path d="M60 64c-14 0-22 10-24 26l-12 41h72l-12-41c-2-16-10-26-24-26Z" fill="#a8243a" {...S} />
    <path d="M24 131c24 5 48 5 72 0" stroke={p.m} strokeWidth="3" fill="none" />
    <path d="M42 48c0-15 8-21 18-21s18 6 18 21c2 8 4 20 0 28-4 2-8 0-9-3V50H51v23c-1 3-5 5-9 3-4-8-2-20 0-28Z" fill="#1d1a24" {...S} />
    <Face skin="#f3dcc0" lips="#c8203a" />
    <circle cx="66" cy="57" r=".9" fill={INK} />
    <circle cx="74" cy="38" r="4.5" fill="#c23a48" {...S} /><path d="M72 38c2-2 4-1 4 1" stroke="#7c1a24" fill="none" />
    <Hand x={40} y={100} skin="#f3dcc0" />
    <g className="c-prop pr-fan">
      <path d="M84 98 72 78a20 20 0 0 1 26 0Z" fill="#1d1a24" {...S} /><path d="M84 98 78 76 M84 98 85 75 M84 98 92 77" stroke="#c23a48" strokeWidth="1.2" />
      <Hand x={84} y={98} skin="#f3dcc0" />
    </g>
  </>,
  baron: (p) => <>
    <path d="M60 64c-22 0-32 15-32 36 0 18 8 31 32 31s32-13 32-31c0-21-10-36-32-36Z" fill="#4a3a5a" {...S} />
    <path d="M50 66h20l4 40H46Z" fill={p.m} {...S} /><path d="M50 86c5 4 10 4 14 0" stroke={GOLD} strokeWidth="1.4" fill="none" />
    <Face skin="#efc9a8" />
    <path d="M50 58c3-4 7-3 10-1 3-2 7-3 10 1-3 0-4 2-6 2-2 0-3-1-4-2-1 1-2 2-4 2-2 0-3-2-6-2Z" fill="#3a2e26" {...S} strokeWidth=".8" />
    <g fill="none" stroke={GOLD} strokeWidth="1.5"><circle cx="65.5" cy="50" r="4.4" /><path d="M69.5 52c2 6 1 10-2 14" /></g>
    <rect x="47" y="14" width="26" height="26" rx="1.5" fill="#1d1a24" {...S} /><rect x="47" y="33" width="26" height="4" fill={p.m} /><ellipse cx="60" cy="40" rx="21" ry="4" fill="#1d1a24" {...S} />
    <Hand x={34} y={100} skin="#efc9a8" />
    <g className="c-prop pr-tap">
      <path d="M88 132 85 94" stroke="#1d1a24" strokeWidth="2.6" /><circle cx="85" cy="92" r="3.2" fill={GOLD} {...S} />
      <Hand x={86} y={100} skin="#efc9a8" />
    </g>
  </>,
  imp: (p) => <>
    <path className="c-wing-l" d="M46 80c-12-12-26-12-34-6 6 2 8 6 8 10 4-3 9-3 12 1 2-4 8-5 14-5Z" fill="#5a1520" {...S} />
    <path className="c-wing-r" d="M74 80c12-12 26-12 34-6-6 2-8 6-8 10-4-3-9-3-12 1-2-4-8-5-14-5Z" fill="#5a1520" {...S} />
    <path className="c-tail" d="M72 118c12 6 22 0 20-10" stroke="#a3283a" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    <path className="c-tail" d="M90 104l7-2-2 7Z" fill="#a3283a" {...S} />
    <path d="M50 120h8v12h-8Z M62 120h8v12h-8Z" fill="#8a1f2e" {...S} />
    <path d="M60 68c-15 0-21 10-21 25 0 18 8 30 21 30s21-12 21-30c0-15-6-25-21-25Z" fill={p.m} {...S} /><ellipse cx="60" cy="100" rx="10" ry="13" fill="#c8505d" />
    <path d="M47 42c-6-5-7-14-3-20 1 8 5 12 10 13Z M73 42c6-5 7-14 3-20-1 8-5 12-10 13Z" fill="#f2e2c4" {...S} />
    <Face skin="#d9434f" blush={false} />
    <path d="M57 57l1 2.5 1-2.5 M61 57l1 2.5 1-2.5" stroke="#fff" strokeWidth="1" fill="#fff" />
    <Hand x={40} y={98} skin="#d9434f" />
    <g className="c-prop pr-bob">
      <path d="M88 130V50" stroke="#2a2530" strokeWidth="2.8" /><path d="M80 52V43 M88 52V39 M96 52V43 M80 52h16" stroke={GOLD} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <Hand x={88} y={96} skin="#d9434f" />
    </g>
  </>,
  // 说书人自己的伙伴：钟楼看守，捧着一本魔典、怀表挂在胸前
  storyteller: (p) => <>
    <path d="M60 34c-22 0-34 20-36 50-1 18-4 30-8 47 14 4 30 5 44 5s30-1 44-5c-4-17-7-29-8-47-2-30-14-50-36-50Z" fill={p.m} {...S} />
    <path d="M38 76c8 10 36 10 44 0" stroke={GOLD} strokeWidth="1.6" fill="none" opacity=".7" />
    <circle cx="60" cy="61" r="19" fill="#120f18" />
    <Face y={63} r={15} skin="#efe0cc" />
    <path d="M51 71q9 9 18 0c-2 9-16 9-18 0Z" fill="#d9d2c8" {...S} strokeWidth=".8" />
    <g className="c-prop pr-page">
      <path d="M60 96c-8-4-15-4-21-1v18c6-3 13-3 21 1Z" fill="#3a2a46" {...S} />
      <path d="M60 96c8-4 15-4 21-1v18c-6-3-13-3-21 1Z" fill="#3a2a46" {...S} />
      <path className="c-page" d="M60 96c5-3 11-4 16-3v17c-5-1-11 0-16 3Z" fill="#f4efe2" {...S} />
      <circle cx="49" cy="103" r="3.5" fill="none" stroke={GOLD} strokeWidth="1.4" />
      <Hand x={39} y={106} skin="#efe0cc" /><Hand x={81} y={106} skin="#efe0cc" />
    </g>
    <g className="c-watch"><circle cx="60" cy="84" r="5" fill={GOLD} {...S} /><path d="M60 84v-3 M60 84l2 1" stroke={INK} strokeWidth="1" /></g>
  </>,
}

function Lantern() {
  return (
    <g className="c-lantern">
      <circle className="c-glow" cx="94" cy="114" r="20" fill="url(#c-lamp)" />
      <path d="M90 100v6" stroke="#9c7420" strokeWidth="1.5" />
      <rect x="87.5" y="106" width="13" height="15" rx="3.5" fill="#3a2a16" stroke={GOLD} strokeWidth="1.4" />
      <rect className="c-flame" x="91" y="109.5" width="6" height="8" rx="3" fill="#ffd27a" />
    </g>
  )
}

// 斗篷形态（所有人一样）
function Veiled() {
  return <>
    <Lantern />
    <path fill="#2e2840" d="M60 34c-22 0-34 20-36 50-1 18-4 30-8 40 14 6 30 8 44 8s30-2 44-8c-4-10-7-22-8-40-2-30-14-50-36-50Z" stroke="#6f6590" strokeWidth="1.5" />
    <circle cx="60" cy="63" r="20" fill="#14111c" />
    <Face y={64} r={16.5} skin="#f4e7d3" />
    <g className="c-medal">
      <circle cx="60" cy="101" r="12.5" fill="#14111c" stroke="#6f6590" strokeWidth="1.6" />
      <g transform="translate(50.4 91.4) scale(.8)" fill="none" stroke="#6f6590" strokeWidth="1.9" strokeLinecap="round"><circle cx="12" cy="10" r="3" /><path d="M10.5 12.5 9.5 19h5l-1-6.5" /></g>
    </g>
    <circle className="c-hand-r" cx="88" cy="99" r="5.5" />
    <g className="c-hand-l"><circle cx="32" cy="101" r="5.5" /></g>
  </>
}

// 每个角色的待机小动作和台词。台词都是原创的，口吻贴近角色。
// reveal = 揭开身份时；target = 夜里要你选人；wait = 等说书人给信息；info = 送上信息；ack = 睁眼确认
const ROLES = {
  washerwoman: { q: 'sway', reveal: '衣服上的每一道褶子，我都记得。', wait: '我去晾衣绳那边看看……', info: '洗衣房里听来的：' },
  librarian: { q: 'peek', reveal: '外来者？书上都写着呢。', wait: '让我翻翻名册……', info: '书页里夹着的：' },
  investigator: { q: 'peek', reveal: '有个爪牙，就藏在两个人中间。', wait: '我在找线索，别出声……', info: '我查到了：' },
  chef: { q: 'bob', reveal: '坏人挨着坐，汤里就有怪味。', wait: '汤快熬好了……', info: '今晚的汤尝起来：' },
  empath: { q: 'glow', reveal: '我能感觉到身边的人善不善良。', wait: '我在感受左右两边……', info: '我心里感觉到：' },
  fortune_teller: { q: 'glow', target: '选两个人，让水晶球看看。', reveal: '水晶球不会骗人……大多数时候。', wait: '水晶球在起雾……', info: '水晶球显示：' },
  undertaker: { q: 'bob', reveal: '今天被送走的人，我知道他是谁。', wait: '我去墓地一趟……', info: '棺木里躺着的是：' },
  monk: { q: 'glow', target: '今晚想护住谁？', reveal: '我的祈祷能挡住恶魔一夜。' },
  ravenkeeper: { q: 'bob', target: '我倒下了……最后再看一个人。', reveal: '如果我夜里死去，乌鸦会替我看清一个人。', wait: '乌鸦飞出去了……', info: '乌鸦带回来的：' },
  virgin: { q: 'sway', reveal: '第一个提名我的镇民，要付出代价。' },
  slayer: { q: 'bob', reveal: '我只有一支箭，得留给恶魔。' },
  soldier: { q: 'bob', reveal: '恶魔的刀，砍不动我。' },
  mayor: { q: 'bob', reveal: '镇子由我守着，撑到最后就是胜利。' },
  butler: { q: 'bow', target: '明天我该追随哪位主人？', reveal: '主人投票，我才投票。' },
  drunk: { q: 'sway', reveal: '嗝……我是谁来着？' },
  recluse: { q: 'peek', reveal: '大家看我的眼神……总有点怪。' },
  saint: { q: 'glow', reveal: '千万别让他们处决我。' },
  poisoner: { q: 'bubble', target: '今晚给谁加点料？', reveal: '一滴就够，没人会发现。' },
  spy: { q: 'peek', reveal: '魔典里的秘密，我全看过。', ack: '魔典摊开了，快看。' },
  scarlet_woman: { q: 'sway', reveal: '恶魔倒下的时候，我会接过一切。', ack: '王冠落到我头上了。' },
  baron: { q: 'bob', reveal: '镇上多了几个怪人，都是我安排的。' },
  imp: { q: 'flick', target: '今晚，谁该睡不醒？', reveal: '天黑之后，这个镇子归我。', ack: '新的恶魔醒了。' },
  storyteller: { q: 'bob' },
}

export const VEILED_LINES = ['我在呢。', '记好你听到的每一句话。', '别急着相信任何人。', '你说话的时候，我替你看着大家的表情。', '天亮之前，我陪着你。']
export const SLEEP_LINES = ['嘘……还没轮到我们。', '我替你听着动静。', '呼……', '有人在夜里走动……不是我们。']
export const ST_LINES = ['醉酒和中毒的人，假信息也要给得像真的。', '夜里慢一点，玩家更有代入感。', '长按圆盘上的座位，可以快速录入声称。',
  '拿不准的时候，想想怎样让这局更好玩。', '白天多听少说，信息板帮你记着。', '投票时数慢一点，留点悬念。']

export function lineFor(role, kind) {
  const r = ROLES[role] || {}
  if (kind === 'reveal') return r.reveal
  if (kind === 'target') return r.target || '选好了就交给说书人。'
  if (kind === 'wait') return r.wait || '说书人在准备给你的东西……'
  if (kind === 'info') return r.info || '我打听到了：'
  if (kind === 'ack') return r.ack || '睁眼看看吧。'
  if (kind === 'evil') return role === 'imp' ? '这些是你的爪牙。' : '这些是我们的人。'
  return ''
}

/**
 * role：角色 key（veiled 时忽略）；team：阵营
 * mood：idle | sleep | awake | win | lose；ghost：已死亡；hand：举手（斗篷形态）
 * say：气泡里的话；lines：点它时轮流说的话；still：只展示（放在别的按钮里时用）
 */
export default function Companion({ role, team, veiled, mood = 'idle', ghost, hand, say, lines, size = 132, still, className = '' }) {
  const [tapLine, setTapLine] = useState(null)
  const [hop, setHop] = useState(0)
  const [dropping, setDropping] = useState(false)
  const wasVeiled = useRef(veiled)
  const n = useRef(Math.floor(Math.random() * 10))
  const timer = useRef(null)

  useEffect(() => {
    if (wasVeiled.current && !veiled) {
      wasVeiled.current = veiled
      setDropping(true)
      const t = setTimeout(() => setDropping(false), 900)
      return () => clearTimeout(t)
    }
    wasVeiled.current = veiled
  }, [veiled])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { setTapLine(null) }, [say, veiled])

  const art = !veiled && ART[role]
  const r = (art && ROLES[role]) || {}
  const p = TEAM[role === 'storyteller' ? 'storyteller' : team] || TEAM.storyteller

  function tap(e) {
    e.stopPropagation()
    navigator.vibrate?.(8)
    setHop((h) => h + 1)
    if (lines?.length) {
      setTapLine(lines[n.current++ % lines.length])
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setTapLine(null), 3600)
    }
  }
  const bubble = tapLine || say
  const Body = still ? 'span' : 'button'
  const cls = ['companion', `m-${mood}`, art ? `q-${r.q || 'bob'} r-${role}` : 'veiled', ghost && 'ghost', hand && 'hand-up', dropping && 'dropping', className].filter(Boolean).join(' ')

  return (
    <div className={cls} style={{ '--size': size + 'px' }}>
      {bubble && <div className="c-bubble" key={bubble} aria-live="polite">{bubble}</div>}
      <Body type={still ? undefined : 'button'} className="c-body" onClick={still ? undefined : tap} key={hop}
        aria-label={still ? undefined : '陪伴角色，点一下和它说话'} aria-hidden={still || undefined}>
        <svg viewBox="0 0 120 140" width={size} height={size * 140 / 120} aria-hidden="true">
          <defs>
            <radialGradient id="c-lamp" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffe2a0" stopOpacity=".9" /><stop offset="1" stopColor="#ffb648" stopOpacity="0" /></radialGradient>
          </defs>
          <Shadow />
          <g className="c-figure">
            {art ? art(p) : <Veiled />}
            {dropping && <path className="c-cloak" fill="#2e2840" stroke="#6f6590" strokeWidth="1.5" d="M60 26c-26 0-39 23-41 56-1 19-5 33-9 50 16 5 34 7 50 7s34-2 50-7c-4-17-8-31-9-50-2-33-15-56-41-56Z" />}
          </g>
          <g className="c-zzz"><text x="80" y="34">z</text><text x="88" y="24">z</text><text x="96" y="14">z</text></g>
          {dropping && <g className="c-sparks">{Array.from({ length: 8 }, (_, i) => <circle key={i} cx="60" cy="80" r="1.8" style={{ '--a': `${i * 45}deg` }} />)}</g>}
        </svg>
      </Body>
    </div>
  )
}
