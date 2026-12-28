import { useRef } from 'react'
import Companion from './Companion.jsx'
import Astrolabe from './Astrolabe.jsx'
import { CornerFiligree } from './Filigree.jsx'
import tokenBlue from './assets/art/token_blue.jpg'
import tokenRed from './assets/art/token_red.jpg'
import { cn, isDemon, isEvil, teamOf } from './util.js'

const LONG_MS = 450

function seatPos(i, n, rx = 40.5, ry = 40.5) {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  const nx = Math.cos(a)
  const ny = Math.sin(a)
  return {
    left: `${50 + rx * nx}%`,
    top: `${50 + ry * ny}%`,
    '--nx': nx.toFixed(4),
    '--ny': ny.toFixed(4),
    '--name-gap': ny > 0.82 ? '15px' : '4px',
  }
}

const MARK_LEGEND = {
  poison: ['毒', '中毒'],
  protect: ['护', '受保护免死'],
  drunk: ['醉', '醉酒'],
  herring: ['扰', '占卜师干扰项'],
  master: ['主', '管家的主人'],
  da: ['代', '魔鬼代言人免处决'],
  witch: ['巫', '女巫诅咒'],
  grandchild: ['孙', '祖母的孙子'],
  'evil-twin': ['恶双', '镜像双子(邪)'],
  'good-twin': ['善双', '善良双子(善)'],
  mad: ['狂', '洗脑师疯狂'],
  halfdead: ['假', '僵怖假死中'],
  ghost: ['票', '还有死者票'],
}

function getSeatMarks(x, meta, s) {
  const role = s.roles[x]
  const dead = !s.alive.includes(x)
  const marks = []
  if ((s.poisoned_seats || []).includes(x) || s.poisoned === x) marks.push(['毒', 'poison', '中毒'])
  if ((s.protected_seats || []).includes(x) || s.protected === x) marks.push(['护', 'protect', '受保护免死'])
  if ((s.drunk_seats || []).includes(x) || role === 'drunk') {
    const title = role === 'drunk' ? `酒鬼，以为自己是${cn(meta, s.drunk_as)}` : role === 'lunatic' ? `疯子，以为自己是${cn(meta, s.lunatic_as)}` : '醉酒'
    marks.push(['醉', 'drunk', title])
  }
  if (s.red_herring === x) marks.push(['扰', 'herring', '占卜师干扰项（红鲱鱼）'])
  if (Object.values(s.master || {}).includes(x)) marks.push(['主', 'master', '管家的主人'])
  if (s.da_protected === x) marks.push(['代', 'da', '魔鬼代言人免处决'])
  if (s.witch_cursed === x) marks.push(['巫', 'witch', '女巫诅咒（提名即死）'])
  if (s.grandchild === x) marks.push(['孙', 'grandchild', '祖母的孙子'])
  if (role === 'evil_twin') marks.push(['恶双', 'evil-twin', '镜像双子（邪恶）'])
  if (s.evil_twin_good === x) marks.push(['善双', 'good-twin', '对立善良双子（被处决则邪恶胜）'])
  if (s.madness?.[x]) marks.push(['狂', 'mad', `疯狂：${cn(meta, s.madness[x])}`])
  if (role === 'zombuul' && s.zombuul_half_dead) marks.push(['假', 'halfdead', '僵怖假死中'])
  if (dead && s.ghost.includes(x)) marks.push(['票', 'ghost', '还有死者票'])
  return marks
}

// 座位圆盘：点按 = 当前操作（选目标 / 计票 / 打开座位），长按或右键 = 打开座位详情
export default function Ring({ meta, s, sel, onClick, onLong, voting }) {
  const n = s.n
  const p = s.pending || {}
  let activeSeats = []
  if (s.phase === 'night') {
    if (p.role === 'evil_twin_info') {
      const et = Object.entries(s.roles).filter(([, r]) => r === 'evil_twin').map(([x]) => +x)
      activeSeats = [...et, ...(s.evil_twin_good ? [s.evil_twin_good] : [])]
    } else if (p.seat) activeSeats = [p.seat]
    else if (p.role === 'demon_info') activeSeats = Object.entries(s.roles).filter(([, r]) => isDemon(meta, r)).map(([x]) => +x)
    else if (p.role === 'minion_info') activeSeats = Object.entries(s.roles).filter(([, r]) => teamOf(meta, r) === 'minion').map(([x]) => +x)
  }
  const focusSeat = activeSeats[0] || (s.phase === 'day' ? s.current : null) || (sel.length ? sel[sel.length - 1] : null)
  const handAngle = focusSeat ? ((focusSeat - 1) / n) * 360 : null
  const lastSel = sel.length ? sel[sel.length - 1] : null
  const subAngle = lastSel && lastSel !== focusSeat ? ((lastSel - 1) / n) * 360 : null

  // 收集当前场上实际出现的角标类别，生成底部极简动态图例
  const usedMarkKeys = new Set()
  const seatMarks = {}
  for (let x = 1; x <= n; x++) {
    const ms = getSeatMarks(x, meta, s)
    seatMarks[x] = ms
    ms.forEach(([, cls]) => usedMarkKeys.add(cls))
  }
  const legendItems = [...usedMarkKeys].filter((k) => MARK_LEGEND[k])

  return (
    <section className="ring-stage ornate-box" aria-label="座位圆盘">
      <CornerFiligree />
      <div className="ring">
        <Astrolabe phase={s.phase} angle={handAngle} subAngle={subAngle} />
        {s.phase === 'over' && (
          <div className="center-banner">
            <div className={'big ' + s.winner}>{s.winner === 'good' ? '好人胜利' : '邪恶胜利'}</div>
          </div>
        )}
        {Array.from({ length: n }, (_, i) => {
          const x = i + 1
          const pos = seatPos(i, n)
          const role = s.roles[x]
          const evilAlign = s.alignments ? s.alignments[x] === 'evil' : isEvil(meta, role)
          const tok = evilAlign ? tokenRed : tokenBlue
          return (
            <Seat key={x} x={x} meta={meta} s={s} marks={seatMarks[x]}
              style={{ ...pos, '--tok-img': `url(${tok})` }}
              selected={sel.includes(x)} actor={activeSeats.includes(x)}
              option={p.kind === 'choose' && p.options?.includes(x)} voting={voting}
              onClick={onClick} onLong={onLong} small={n > 10} tiny={n >= 13} />
          )
        })}
      </div>
      {legendItems.length > 0 && (
        <div className="ring-legend" aria-label="当前场上标记图例">
          {legendItems.map((k) => (
            <span key={k} className="legend-item">
              <i className={'mk ' + k}>{MARK_LEGEND[k][0]}</i>
              <span>{MARK_LEGEND[k][1]}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

function Seat({ x, meta, s, marks, style, selected, actor, option, onClick, onLong, voting, small, tiny }) {
  const timer = useRef(null)
  const fired = useRef(false)
  const role = s.roles[x]
  const dead = !s.alive.includes(x)

  // 圆盘直接显示酒鬼/疯子/哲学家的假身份或夺取身份副标
  const subRole = role === 'drunk' && s.drunk_as
    ? `假:${cn(meta, s.drunk_as)}`
    : role === 'lunatic' && s.lunatic_as
      ? `假:${cn(meta, s.lunatic_as)}`
      : role === 'philosopher' && s.philosopher_as
        ? `夺:${cn(meta, s.philosopher_as)}`
        : null

  const down = (e) => {
    if (e.button === 2) return
    fired.current = false
    timer.current = setTimeout(() => { fired.current = true; onLong(x) }, LONG_MS)
  }
  const up = () => {
    clearTimeout(timer.current)
    if (!fired.current) onClick(x)
  }
  const cls = ['seat', 'medallion', teamOf(meta, role), dead && 'dead', selected && 'selected', actor && 'actor', option && 'option',
    voting && (dead && !s.ghost.includes(x) ? 'novote' : 'canvote'), small && 'small', tiny && 'tiny'].filter(Boolean).join(' ')
  return (
    <button className={cls} style={style} onPointerDown={down} onPointerUp={up}
      onPointerLeave={() => clearTimeout(timer.current)}
      onContextMenu={(e) => { e.preventDefault(); clearTimeout(timer.current); fired.current = true; onLong(x) }}
      aria-label={`${x}号 ${s.names[x - 1]} ${cn(meta, role)}${subRole ? ' ' + subRole : ''}${dead ? ' 已死亡' : ''}`} aria-pressed={selected}>
      <span className="num">{x}</span>
      <Companion role={role} size={46} />
      <span className="role">{cn(meta, role)}</span>
      {subRole && <span className="sub-role">{subRole}</span>}
      {s.names[x - 1] !== `${x}号` && <span className="name under-name">{s.names[x - 1]}</span>}
      {(actor || marks.length > 0) && (
        <span className="seat-inward">
          {actor && <span className="active-pill">行动</span>}
          {marks.length > 0 && (
            <span className="marks">{marks.map(([t, c, title]) => <i key={c} className={c} title={title}>{t}</i>)}</span>
          )}
        </span>
      )}
    </button>
  )
}
