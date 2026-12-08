import { useEffect, useRef, useState } from 'react'
import { forgetSeat, req, saveSeat, store } from './api.js'
import { clockIndex, useLive, useTicker } from './live.js'
import Square from './Square.jsx'
import Icon from './Icon.jsx'
import Companion, { lineFor, SLEEP_LINES, VEILED_LINES } from './Companion.jsx'
import { Modal, Splash, PhaseCurtain } from './ui.jsx'
import { cn, eventText, fmtInfo, seatName, TEAM_CN } from './util.js'

// 玩家页：线上局的“手机”。夜里轮到自己时醒来操作，白天看广场、申请提名、举手投票。
export default function Player({ meta, room, seat, k }) {
  const base = `/api/r/${room}/p/${seat}`
  const [d, setD, connected, err, skew] = useLive({ url: `${base}?k=${encodeURIComponent(k || '')}` },
    `/api/r/${room}/ws?seat=${seat}&k=${encodeURIComponent(k || '')}`)
  const [toast, setToast] = useState(null)

  const toastTimer = useRef(null)
  useEffect(() => { document.documentElement.dataset.theme = 'night'; document.title = `${seat}号 · 房间 ${room} · 钟楼魔典` }, [room, seat])
  // 令牌确认有效后存进浏览器，并从地址栏里拿掉（开着语音共享屏幕时不会把链接露出去）
  useEffect(() => {
    if (!k || !d) return
    saveSeat(room, { seat, token: k })
    if (location.hash.includes('?')) history.replaceState(null, '', `#/r/${room}/p/${seat}`)
  }, [room, seat, k, !!d]) // eslint-disable-line react-hooks/exhaustive-deps

  async function act(body) {
    try { setD(await req(`${base}/act?k=${encodeURIComponent(k)}`, body)); return true } catch (e) {
      setToast(e.message); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3000); return false
    }
  }

  if (err?.status === 404) {
    return <Splash title={`没有房间 ${room}`}><p>房间太久没人用，已经被清理了。</p><a className="btn" href="#/">回首页</a></Splash>
  }
  if (err?.status === 403 || (!k && !d)) {
    return (
      <Splash title="这个座位链接用不了">
        <p>你可能被说书人移出了座位，或者链接不完整。</p>
        <a className="btn" href={`#/r/${room}`} onClick={() => forgetSeat(room, seat)}>重新进房选座</a>
      </Splash>
    )
  }
  if (!d) return err ? <Splash title="连不上服务器"><p>检查一下网络，页面会自动重试。</p></Splash> : <Splash loading />
  const names = d.seats ? d.seats.map((x) => x.name) : []

  return (
    <main className={'player phase-' + d.phase}>
      <PhaseCurtain phase={d.phase} day={d.day} />
      <header className="p-head">
        <h1><span className="no">{d.seat}</span><span className="nm">{d.name && d.name !== `${d.seat}号` ? d.name : `${d.seat} 号`}</span></h1>
        <span className="status">
          <i className={'dot' + (connected ? ' on' : '')} />
          {connected ? `房间 ${room}` : '重连中…'} · {{ setup: '等待开局', bench: '旁观', over: '已结束' }[d.phase] || `第 ${d.day} ${d.phase === 'night' ? '夜' : '天'}`}
        </span>
      </header>
      {d.phase === 'setup' && <Lobby d={d} room={room} seat={seat} k={k} />}
      {d.phase === 'bench' && <div className="card"><h3>这一局没有你的座位</h3><p className="muted">这局是 {d.n} 人局，你坐在 {d.seat} 号。可以先旁听，或者请说书人下一局把人数加上。</p></div>}
      {!['setup', 'bench'].includes(d.phase) && <Game meta={meta} d={d} names={names} act={act} skew={skew.current} room={room} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  )
}

function Lobby({ d, room, seat, k }) {
  async function leave() {
    try { await req(`/api/r/${room}/p/${seat}/leave?k=${encodeURIComponent(k)}`, {}) } catch { /* 已经不在座位上 */ }
    forgetSeat(room, seat)
    location.hash = `#/r/${room}`
  }
  const seats = Object.entries(d.lobby).map(([x, nm]) => [+x, nm]).sort((a, b) => a[0] - b[0])
  return (
    <section className="card">
      <h2>你已入座，等说书人开局</h2>
      <p className="muted">开局后这里会弹出你的身份。这个页面不用一直盯着，轮到你时手机会震动。</p>
      <h4>已入座 {seats.length} 人</h4>
      <ul className="town">{seats.map(([x, nm]) => <li key={x} className={x === seat ? 'me' : ''}><span className="num">{x}</span>{nm}{x === seat ? '（我）' : ''}</li>)}</ul>
      <div className="lobby-buddy"><Companion veiled say="等大家坐齐，就要开始了。" lines={VEILED_LINES} size={110} /></div>
      <button className="ghost wide" onClick={leave}>换个座位</button>
    </section>
  )
}

function Game({ meta, d, names, act, skew, room }) {
  const wake = d.wake
  const [infoSeen, setInfoSeen] = useState(() => store.get(`botc_seen_${room}_${d.seat}_${d.gid}`) || 0)
  const [dealt, setDealt] = useState(() => !!store.get(`botc_dealt_${room}_${d.seat}_${d.gid}`))
  const prevWake = useRef(null)

  // 轮到自己 / 收到新信息：震动提醒（后台标签页也能感觉到）
  useEffect(() => {
    if (wake && !prevWake.current) navigator.vibrate?.([120, 80, 120])
    prevWake.current = wake
  }, [wake])
  useEffect(() => { if (d.infos.length > infoSeen) navigator.vibrate?.(200) }, [d.infos.length, infoSeen])

  const seenInfo = () => { store.set(`botc_seen_${room}_${d.seat}_${d.gid}`, d.infos.length); setInfoSeen(d.infos.length) }
  const seenDeal = () => { store.set(`botc_dealt_${room}_${d.seat}_${d.gid}`, 1); setDealt(true) }

  return (
    <>
      {!dealt && d.phase !== 'over' && (
        <Modal center label="你的身份">
          <h2>你的身份发下来了</h2>
          <p className="muted">确认旁边没人看你的屏幕，再按住卡片。斗篷下面就是你的角色。</p>
          <RoleCard meta={meta} d={d} names={names} />
          <button className="primary wide" onClick={seenDeal}>我记住了</button>
        </Modal>
      )}
      {dealt && d.infos.length > infoSeen && (
        <Modal center label="你得到了信息" className="info-card">
          <Companion role={d.role} team={d.team} mood="awake" say={lineFor(d.role, 'info')} size={96} />
          <div className="eyebrow">第 {d.infos.at(-1).night} 夜 · {cn(meta, d.infos.at(-1).role)}</div>
          <h2>你得到了信息</h2>
          {d.infos.slice(infoSeen).map((i, j) => <p key={j} className="info-big">{fmtInfo(meta, i.role, i.info, names)}</p>)}
          <p className="muted small">之后可以在下面“我收到的信息”里再看。</p>
          <button className="primary wide" onClick={seenInfo}>收到</button>
        </Modal>
      )}

      {d.phase === 'night' && <Night meta={meta} d={d} names={names} wake={wake} act={act} skew={skew} />}
      {d.phase === 'day' && <Day meta={meta} d={d} names={names} act={act} skew={skew} />}
      {d.phase === 'over' && <Over meta={meta} d={d} names={names} />}

      <RoleCard meta={meta} d={d} names={names} />

      <section className="card">
        <h3>我收到的信息</h3>
        {d.infos.length === 0 ? <p className="muted">还没有。夜里说书人给你的信息会记在这里。</p> : (
          <ul className="infos">
            {d.infos.map((i, j) => <li key={j}><span className="tag">第{i.night}夜</span>{fmtInfo(meta, i.role, i.info, names)}</li>)}
          </ul>
        )}
      </section>

      <Timeline meta={meta} d={d} names={names} />

      <details className="card almanac-mini">
        <summary>剧本角色</summary>
        {Object.entries(meta.teams).map(([t, rs]) => (
          <div key={t} className={t}>
            <h4>{TEAM_CN[t]}</h4>
            {rs.map((x) => <p key={x} className="small"><b>{cn(meta, x)}</b>：{meta.roles[x].ability}</p>)}
          </div>
        ))}
      </details>
    </>
  )
}

// 身份卡：按住才显示。邪恶玩家的队友也在这里面一起显示——不能单独放一个“按住查看邪恶队友”的框，
// 旁人一眼就能看出谁是坏人；没按住时所有人的界面完全一样
function RoleCard({ meta, d, names }) {
  const [reveal, setReveal] = useState(false)
  const r = meta.roles[d.role]
  return (
    <button className={'role-card ' + (reveal ? r.team : 'hidden')}
      onPointerDown={() => setReveal(true)} onPointerUp={() => setReveal(false)} onPointerLeave={() => setReveal(false)} onPointerCancel={() => setReveal(false)}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setReveal(true)} onKeyUp={() => setReveal(false)} onBlur={() => setReveal(false)}
      onContextMenu={(e) => e.preventDefault()} aria-label="按住查看身份">
      <Companion still veiled={!reveal} role={d.role} team={r.team} mood={reveal ? 'awake' : 'idle'} size={reveal ? 112 : 96}
        say={reveal ? lineFor(d.role, 'reveal') : null} />
      {reveal ? <>
        <span className="team">{TEAM_CN[r.team]}</span>
        <b>{r.cn}</b>
        <span className="ability">{r.ability}</span>
        {d.demon && <EvilTeam meta={meta} d={d} names={names} />}
      </> : <span><Icon name="eye" size={18} />按住揭开斗篷</span>}
    </button>
  )
}

function EvilTeam({ meta, d, names }) {
  return (
    <span className="card evil">
      <span>恶魔：{d.demon.map((x) => seatName(names, x)).join('、')}</span>
      <span>爪牙：{d.minions.map((x) => seatName(names, x)).join('、') || '无'}</span>
      {d.bluffs && <span>可用伪装：{d.bluffs.map((b) => cn(meta, b)).join('、')}</span>}
    </span>
  )
}

function Night({ meta, d, names, wake, act, skew }) {
  const [sel, setSel] = useState([])
  const wakeKey = JSON.stringify(wake && [wake.kind, wake.role])
  useEffect(() => { setSel(wake?.picked || []) }, [wakeKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const dead = !d.seats.find((x) => x.seat === d.seat)?.alive
  // 醒来时角色揭开斗篷、亮灯，用自己的口吻提示这一步要做什么
  const buddy = (kind) => <Companion role={d.role} team={d.team} mood="awake" ghost={dead} size={92} say={lineFor(meta.roles[wake.role] ? wake.role : d.role, kind)} />
  if (!wake) {
    return (
      <section className="sleep">
        <Companion veiled mood="sleep" ghost={dead} lines={SLEEP_LINES} size={128} />
        <h2>夜晚，请闭眼</h2>
        <p>轮到你时这里会亮起来，手机会震动。</p>
        <NightLore />
      </section>
    )
  }
  const role = meta.roles[wake.role]
  if (wake.kind === 'target') {
    const ok = (x) => !(wake.not_self && x === d.seat)
    const click = (x) => {
      if (!ok(x)) return
      setSel((v) => (v.includes(x) ? v.filter((y) => y !== x) : wake.count === 1 ? [x] : [...v, x].slice(-wake.count)))
    }
    return (
      <section className="wake">
        <div className="wake-head">{buddy('target')}<div>
          <div className="eyebrow">轮到你了</div>
          <h2>{role.cn}：选择 {wake.count} 名玩家{wake.not_self ? '（不能选自己）' : ''}</h2>
        </div></div>
        <p className="muted small">{role.ability}</p>
        <Square d={d} me={d.seat} sel={sel} onClick={click} skew={skew} pickable={ok}
          center={<><div className="big">{sel.length ? sel.map((x) => `${x}号`).join('、') : '点选座位'}</div></>} />
        {wake.picked && <p className="ok center-text">已提交 {wake.picked.map((x) => seatName(names, x)).join('、')}，等说书人确认。确认前可以改。</p>}
        <button className="primary big wide" disabled={sel.length !== wake.count || (wake.picked && same(sel, wake.picked))}
          onClick={() => act({ type: 'target', targets: sel })}>{wake.picked ? (same(sel, wake.picked) ? '已提交' : '改成这个选择') : '提交选择'}</button>
      </section>
    )
  }
  if (wake.kind === 'wait') {
    return (
      <section className="wake">
        <div className="wake-head">{buddy('wait')}<div>
          <div className="eyebrow">轮到你了</div>
          <h2>{role.cn}</h2>
        </div></div>
        <p className="muted">说书人正在准备给你的信息，稍等一下。</p>
      </section>
    )
  }
  // ack：邪恶互认 / 间谍看魔典 / 成为小恶魔
  return (
    <section className="wake">
      <div className="wake-head">{buddy(['minion_info', 'demon_info'].includes(wake.role) ? 'evil' : 'ack')}<div>
        <div className="eyebrow">轮到你了</div>
        <h2>{wake.role === 'minion_info' ? '认识你的队友' : wake.role === 'demon_info' ? '认识你的爪牙' : wake.grimoire ? '看看魔典' : wake.note || cn(meta, wake.role)}</h2>
      </div></div>
      {['minion_info', 'demon_info'].includes(wake.role) && d.demon && <EvilTeam meta={meta} d={d} names={names} />}
      {wake.grimoire && <Grimoire meta={meta} g={wake.grimoire} names={names} />}
      {wake.done ? <p className="ok center-text">已确认，等说书人继续</p>
        : <button className="primary big wide" onClick={() => act({ type: 'ack' })}>我知道了</button>}
    </section>
  )
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

function Grimoire({ meta, g, names }) {
  return (
    <div className="card inner">
      <h3>魔典（只有你能看到）</h3>
      <ul className="town">
        {Object.entries(g.roles).map(([x, r]) => (
          <li key={x}><span className="num">{x}</span>{names[x - 1]} · <b className={meta.roles[r].team}>{cn(meta, r)}</b>
            {r === 'drunk' && <span className="tag">以为是{cn(meta, g.drunk_as)}</span>}
            {+x === g.poisoned && <span className="tag">中毒</span>}
            {+x === g.red_herring && <span className="tag">红鲱鱼</span>}
          </li>
        ))}
      </ul>
      {g.bluffs?.length > 0 && <p className="small muted">恶魔伪装：{g.bluffs.map((b) => cn(meta, b)).join('、')}</p>}
    </div>
  )
}

function Day({ meta, d, names, act, skew }) {
  const [mode, setMode] = useState(null) // nominate / slayer
  const [target, setTarget] = useState(null)
  const v = d.vote
  useTicker(v?.started_at != null)
  const alive = d.seats.find((x) => x.seat === d.seat)?.alive
  const canVote = alive || d.seats.find((x) => x.seat === d.seat)?.ghost_vote
  const need = Math.ceil(d.seats.filter((x) => x.alive).length / 2)
  const name = (x) => seatName(names, x)
  const idx = clockIndex(v, skew)
  const myLocked = v && idx > v.order.indexOf(d.seat)
  const hand = v?.hands?.includes(d.seat)
  const myReq = (t) => d.my_requests?.find((r) => r.type === t)

  const pickable = (x) => mode !== 'nominate' || !d.nominees.includes(x)
  const center = v ? <>
    <div className="big">对 {v.target} 号投票</div>
    <div className="muted">{v.hands.length} 人举手 · 处决需 {need}</div>
    {v.started_at != null && <div className="hint">{idx < v.order.length ? `数到 ${v.order[Math.max(idx, 0)]} 号` : '计票中'}</div>}
  </> : <>
    <Icon name="sun" size={28} className="sun" />
    <div className="big">{mode ? `选择${mode === 'nominate' ? '提名' : '开枪'}对象` : d.day_closed ? '今天已处决' : '讨论中'}</div>
    <div className="muted">处决至少 {need} 票</div>
  </>

  return (
    <section className="day">
      <Square d={d} me={d.seat} sel={target ? [target] : []} skew={skew} center={center} pickable={mode ? pickable : null}
        onClick={(x) => mode && pickable(x) && setTarget(x)} />

      {v && (
        <div className="card vote-card">
          <h3>对 {name(v.target)} 投票</h3>
          {!canVote ? <p className="muted">你的死者票已经用掉了</p> : <>
            <div className="vote-row">
              <Companion veiled ghost={!alive} hand={hand} size={64} />
              <button className={'hand-btn' + (hand ? ' up' : '')} disabled={myLocked}
                onClick={() => act({ type: 'hand', up: !hand })} aria-pressed={hand}>
                <Icon name="hand" size={26} />{hand ? '已举手，点一下放下' : '举手'}
              </button>
            </div>
            <p className="muted small center-text">
              {myLocked ? `已锁定：你${hand ? '投了票' : '没投票'}` : v.started_at == null ? '说书人开始计票前都可以改' : '指针走到你之前都可以改'}
              {!alive && hand ? ' · 会用掉你的死者票' : ''}
            </p>
          </>}
        </div>
      )}

      {!v && alive && (
        <div className="card">
          {mode ? <>
            <p>{mode === 'nominate' ? '提名' : '公开开枪'}：<b>{target ? name(target) : '在上面点选一名玩家'}</b></p>
            <div className="row">
              <button className="primary" disabled={!target} onClick={async () => { if (await act({ type: mode, target })) { setMode(null); setTarget(null) } }}>提交给说书人</button>
              <button className="ghost" onClick={() => { setMode(null); setTarget(null) }}>取消</button>
            </div>
          </> : (myReq('nominate') || myReq('slayer')) ? <>
            <p>已申请{myReq('nominate') ? `提名 ${name(myReq('nominate').target)}` : `向 ${name(myReq('slayer').target)} 开枪`}，等说书人处理。</p>
            <button className="ghost" onClick={() => act({ type: 'cancel' })}>撤回</button>
          </> : (
            <div className="row wrap">
              <button className="primary" disabled={d.day_closed || d.nominators.includes(d.seat)} onClick={() => setMode('nominate')}>
                {d.nominators.includes(d.seat) ? '今天已提名' : '提名'}</button>
              <button className="ghost" onClick={() => setMode('slayer')}>公开开枪（声称猎手）</button>
            </div>
          )}
        </div>
      )}
      {!v && !alive && <p className="muted center-text">你已死亡，仍然可以发言。{canVote ? '你还有一张死者票，只能用一次。' : '你的死者票已经用掉了。'}</p>}
    </section>
  )
}

function Over({ meta, d, names }) {
  const real = d.reveal?.[d.seat] || d.role
  const won = (d.winner === 'good') === !d.evil
  const say = real !== d.role ? `其实……我一直是${cn(meta, real)}。` : won ? '我们赢了！' : '下一局，再来。'
  return (
    <section className={'card over ' + d.winner}>
      <Companion role={real} team={meta.roles[real]?.team} mood={won ? 'win' : 'lose'} say={say} size={104} />
      <h2>{d.winner === 'good' ? '好人胜利' : '邪恶胜利'}</h2>
      <p>{d.win_reason}</p>
      <ul className="reveal">
        {Object.entries(d.reveal).map(([x, rr]) => (
          <li key={x}>{seatName(names, +x)}：<b className={meta.roles[rr].team}>{cn(meta, rr)}</b>{rr === 'drunk' ? `（以为是${cn(meta, d.drunk_as)}）` : ''}</li>
        ))}
      </ul>
      <details>
        <summary>完整记录（{d.history.length}）</summary>
        <ol className="history">{d.history.map((e, i) => <li key={i}>{eventText(meta, e, names)}</li>)}</ol>
      </details>
    </section>
  )
}

// 小镇公开记录：夜里死亡、提名、投票、开枪、处决
function Timeline({ d, names }) {
  const n = (x) => seatName(names, x)
  const items = []
  const votes = [...(d.vote_log || [])]
  for (const e of d.public || []) {
    const [t, k] = e
    if (t === 'night') items.push(`第${k}夜：${e[2].length ? e[2].map(n).join('、') + ' 死亡' : '平安夜'}`)
    if (t === 'nom') {
      items.push(`第${k}天：${n(e[2])} 提名 ${n(e[3])}${e[4] ? '，贞洁者触发，提名者被处决' : ''}`)
      const vi = votes.findIndex(([day, tg]) => day === k && tg === e[3])
      if (vi >= 0) { const [, , vs] = votes.splice(vi, 1)[0]; items.push(`　投票 ${vs.length} 票：${vs.map((x) => `${x}号`).join(' ') || '无人举手'}`) }
    }
    if (t === 'shot') items.push(`第${k}天：${n(e[2])} 向 ${n(e[3])} 开枪，${e[4] ? '目标死亡' : '无事发生'}`)
    if (t === 'exec') items.push(`第${k}天：${n(e[2])} 被处决`)
  }
  if (!items.length) return null
  return (
    <details className="card" open={d.phase === 'day'}>
      <summary>小镇记录</summary>
      <ul className="infos">{[...items].reverse().map((x, i) => <li key={i}>{x}</li>)}</ul>
    </details>
  )
}

// 夜里闭眼等待时，轮流淡入淡出一条规则小贴士。所有人看到的是同一组通用规则，和自己的身份、夜里的进度都无关，不会泄露信息。
const LORE = [
  ['死者票', '死去的玩家还能发言，也还有一张票。这张票用掉就没了，留到最关键的那次投票。'],
  ['处决', '一次处决至少要存活人数一半的票，并且要比当天其他被提名的人票多。票数一样多，当天谁也不处决。'],
  ['提名', '每位存活玩家每天只能提名一次，每位玩家每天也只能被提名一次。'],
  ['醉酒与中毒', '醉酒或中毒的人自己并不知道。他的能力不起作用，得到的信息也可能是假的。'],
  ['酒鬼', '酒鬼以为自己是一个镇民，从头到尾都不知道真相。'],
  ['恶魔伪装', '恶魔开局会知道三个不在场的好人角色，跳这些身份不会撞上真的那个人。'],
  ['隐士与间谍', '隐士可能被当成邪恶，间谍可能被当成好人。查验结果对不上时，先想想他们。'],
  ['红鲱鱼', '占卜师眼里有一名好人永远像恶魔。查到“有恶魔”，不一定就是真的恶魔。'],
  ['圣徒', '圣徒被处决，好人直接输掉这局。冲动投票之前，听听他怎么说。'],
  ['贞洁者', '贞洁者第一次被镇民提名时，提名的人会立刻被处决。'],
  ['镇长', '只剩三人且当天没有处决时，镇长所在的好人阵营获胜。夜里镇长被杀，也可能有别人替他死。'],
  ['小恶魔传位', '小恶魔可以在夜里杀死自己，把恶魔身份传给一名爪牙。死了恶魔不代表游戏结束。'],
  ['红唇女郎', '恶魔死去时如果还有五名以上玩家存活，红唇女郎会接任成为新的恶魔。'],
  ['猎手', '猎手一局只能开一枪。打中恶魔，恶魔当场死亡；打不中，什么也不会发生。'],
  ['管家', '管家只有在主人投票时才能投票。看到有人总跟着别人举手，可以留个心眼。'],
  ['说谎', '除了说书人，每个人都可以说谎，包括好人。真相藏在信息的交叉验证里。'],
  ['胜负', '恶魔死去，好人获胜；只剩两名存活玩家且恶魔还活着，邪恶获胜。'],
]

function NightLore() {
  const [i, setI] = useState(() => Math.floor(Math.random() * LORE.length))
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % LORE.length), 8000)
    return () => clearInterval(t)
  }, [])
  const [title, text] = LORE[i]
  return (
    <figure className="lore" aria-live="off">
      <figcaption key={'t' + i}>{title}</figcaption>
      <p key={'p' + i}>{text}</p>
    </figure>
  )
}
