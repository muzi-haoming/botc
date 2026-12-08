import { useRef } from 'react'
import { Needle, seatPos } from './Square.jsx'
import Icon from './Icon.jsx'
import Companion from './Companion.jsx'
import { cn, pct, STEP_CN, teamOf } from './util.js'

const LONG_MS = 450

// 座位圆盘：点按 = 当前操作（选目标 / 投票 / 打开座位），长按或右键 = 打开座位信息板
export default function Ring({ meta, s, sel, solve, onClick, onLong, voting, skew }) {
  const n = s.n
  const p = s.pending || {}
  const actor = s.phase === 'night' ? p.seat : null
  return (
    <section className="ring" aria-label="座位圆盘">
      <div className="center">
        <Center meta={meta} s={s} solve={solve} />
      </div>
      {voting && <Needle vote={s.vote} n={n} skew={skew?.current || 0} />}
      {Array.from({ length: n }, (_, i) => {
        const x = i + 1
        const { left, top } = seatPos(i, n)
        const style = { left, top }
        return (
          <Seat key={x} x={x} meta={meta} s={s} style={style} selected={sel.includes(x)} actor={actor === x}
            option={p.kind === 'choose' && p.options?.includes(x)} voting={voting}
            pd={solve?.consistent ? solve.p_demon[x] : null} onClick={onClick} onLong={onLong} small={n > 11} />
        )
      })}
    </section>
  )
}

function Seat({ x, meta, s, style, selected, actor, option, pd, onClick, onLong, voting, small }) {
  const timer = useRef(null)
  const fired = useRef(false)
  const role = s.roles[x]
  const dead = !s.alive.includes(x)
  const claim = s.claims[x]
  const marks = []
  if (s.poisoned === x) marks.push(['毒', 'poison', '今晚 / 今天中毒'])
  if (s.protected === x) marks.push(['护', 'protect', '僧侣保护'])
  if (role === 'drunk') marks.push(['醉', 'drunk', `酒鬼，以为自己是${cn(meta, s.drunk_as)}`])
  if (s.red_herring === x) marks.push(['鲱', 'herring', '红鲱鱼'])
  if (Object.values(s.master || {}).includes(x)) marks.push(['主', 'master', '管家的主人'])
  if (dead && s.ghost.includes(x)) marks.push(['票', 'ghost', '还有死者票'])
  const hand = voting && s.vote?.hands?.includes(x)
  const offline = s.online?.length > 0 && !s.online.includes(x) // 线下局（没人连手机）不显示

  const down = (e) => {
    if (e.button === 2) return
    fired.current = false
    timer.current = setTimeout(() => { fired.current = true; onLong(x) }, LONG_MS)
  }
  const up = () => {
    clearTimeout(timer.current)
    if (!fired.current) onClick(x)
  }
  const cls = ['seat', teamOf(meta, role), dead && 'dead', selected && 'selected', actor && 'actor', option && 'option',
    voting && (dead && !s.ghost.includes(x) ? 'novote' : 'canvote'), small && 'small'].filter(Boolean).join(' ')
  return (
    <button className={cls} style={style} onPointerDown={down} onPointerUp={up}
      onPointerLeave={() => clearTimeout(timer.current)}
      onContextMenu={(e) => { e.preventDefault(); clearTimeout(timer.current); fired.current = true; onLong(x) }}
      aria-label={`${x}号 ${s.names[x - 1]} ${cn(meta, role)}${dead ? ' 已死亡' : ''}`} aria-pressed={selected}>
      <span className="num">{x}</span>
      <Companion still role={role} team={teamOf(meta, role)} ghost={dead} mood={actor ? 'awake' : 'idle'} className={actor ? '' : 'calm'} size={56} />
      <span className="role">{cn(meta, role)}</span>
      {s.names[x - 1] !== `${x}号` && <span className="name">{s.names[x - 1]}</span>}
      {claim && claim !== (role === 'drunk' ? s.drunk_as : role) && <span className="claim" title="公开声称">称{cn(meta, claim)}</span>}
      {marks.length > 0 && (
        <span className="marks">{marks.map(([t, c, title]) => <i key={c} className={c} title={title}>{t}</i>)}</span>
      )}
      {hand && <span className="hand locked"><Icon name="hand" size={15} /></span>}
      {offline && <span className="offline" title="玩家不在线">离线</span>}
      {pd != null && !dead && <span className={'pd' + (pd >= 0.35 ? ' hot' : '')} title="好人视角：是恶魔的概率">{pct(pd)}</span>}
    </button>
  )
}

function Center({ meta, s, solve }) {
  const p = s.pending || {}
  if (s.phase === 'over') return <div className={'big ' + s.winner}>{s.winner === 'good' ? '好人胜利' : '邪恶胜利'}</div>
  if (s.phase === 'night') {
    const who = p.seat ? `${p.seat}号 · ` : ''
    const r = p.role ? (meta.roles[p.role] ? cn(meta, p.role) : STEP_CN[p.role]) : ''
    return (
      <>
        <Icon name="moon" size={30} className="moon" />
        <div className="big">{who}{r}</div>
        <div className="muted">{{ ack: '确认后继续', target: `选择 ${p.count} 名玩家`, info: '给出信息', choose: '说书人选择' }[p.kind]}</div>
        {solve && !solve.exact && <div className="muted">≈ 近似</div>}
      </>
    )
  }
  const need = Math.ceil(s.alive.length / 2)
  const top = Math.max(0, ...Object.values(s.votes || {}))
  return (
    <>
      <Icon name="sun" size={30} className="sun" />
      <div className="big">{s.current != null ? `对 ${s.current} 号投票` : s.day_closed ? '今天已处决' : '提名与投票'}</div>
      <div className="muted">处决至少 {need} 票{top ? ` · 当前最高 ${top}` : ''}</div>
      {solve && !solve.exact && <div className="muted">≈ 近似</div>}
    </>
  )
}
