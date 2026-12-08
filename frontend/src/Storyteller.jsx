import { useCallback, useEffect, useRef, useState } from 'react'
import { api, openRoom } from './api.js'
import { useLive } from './live.js'
import Ring from './Ring.jsx'
import Setup from './Setup.jsx'
import NightStep from './NightStep.jsx'
import DayPanel from './DayPanel.jsx'
import Board from './Board.jsx'
import SeatSheet from './SeatSheet.jsx'
import Links from './Links.jsx'
import { cn, eventText, seatName } from './util.js'
import Icon, { Logo } from './Icon.jsx'
import { Splash, PhaseCurtain } from './ui.jsx'

const IDLE_MS = 30000

export default function Storyteller({ meta, room, k }) {
  const [tok] = useState(() => { try { return openRoom(room, k) } catch { return null } })
  if (!tok) {
    return (
      <Splash title="这里是说书人的页面">
        <p>这台设备上没有房间 {room} 的说书人权限。说书人请用自己的说书人链接打开；玩家从邀请链接进房。</p>
        <a className="btn" href={`#/r/${room}`}>我是玩家，去选座</a>
        <a href="#/">回首页</a>
      </Splash>
    )
  }
  return <StorytellerRoom meta={meta} room={room} tok={tok} k={k} />
}

function StorytellerRoom({ meta, room, tok, k }) {
  const [s, setS, connected, liveErr, skew] = useLive({ url: `/api/r/${room}/st/state`, headers: { 'x-token': tok } }, `/api/r/${room}/ws?k=${tok}`)
  const err = liveErr?.message
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState([])
  const [mode, setMode] = useState(null) // 白天：nominate / slayer
  const [sheet, setSheet] = useState(null)
  const [tab, setTab] = useState('step')
  const [showSolver, setShowSolver] = useState(true)
  const [solve, setSolve] = useState(null)
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('botc_theme') === 'day' ? 'day' : 'night' } catch { return 'night' } })
  const [links, setLinks] = useState(false)
  const [plan, setPlan] = useState({}) // 推荐方案里后续信息位的预填 {座位: 信息}
  const [veiled, setVeiled] = useState(false)
  const [guard, setGuard] = useState(true)
  const [confirmNew, setConfirmNew] = useState(false)
  const toastTimer = useRef(null)

  const say = useCallback((msg) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  useEffect(() => {
    document.title = `说书人 · 房间 ${room} · 钟楼魔典`
    if (k) history.replaceState(null, '', `#/r/${room}/st`) // 令牌已保存，地址栏不再显示
  }, [k, room])

  const apply = (d) => { setS(d); setSel([]); setMode(null) }

  async function call(path, body) {
    setBusy(true)
    try { apply(await api(path, body)); return true } catch (e) { say(e.message); return false } finally { setBusy(false) }
  }
  const send = (ev) => call('/api/st/event', ev)
  const sendMany = (evs) => call('/api/st/events', evs)
  const undo = () => call('/api/st/undo', {})

  // 好人视角概率：每次状态变化后后台刷新
  const nEvents = s?.events?.length
  useEffect(() => {
    if (!showSolver || !s || s.phase === 'setup') return
    let live = true
    api('/api/st/solve').then((r) => live && setSolve(r)).catch(() => live && setSolve(null))
    return () => { live = false }
  }, [nEvents, showSolver]) // eslint-disable-line react-hooks/exhaustive-deps

  // 默认和首页、玩家页同一套暗色；白天 / 夜晚用背景的光来区分（白天烛光暖色，夜晚冷紫）。羊皮纸浅色可以手动切。
  const night = theme === 'night'
  const phase = s?.phase
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('botc_theme', theme) } catch { /* 隐私模式 */ }
  }, [theme])

  // 防偷看：切出页面或 30 秒无操作就遮住魔典
  useEffect(() => {
    if (!guard) return
    let t = setTimeout(() => setVeiled(true), IDLE_MS)
    const poke = () => { clearTimeout(t); t = setTimeout(() => setVeiled(true), IDLE_MS) }
    const vis = () => document.hidden && setVeiled(true)
    const evs = ['pointerdown', 'keydown', 'wheel']
    evs.forEach((e) => addEventListener(e, poke))
    document.addEventListener('visibilitychange', vis)
    return () => { clearTimeout(t); evs.forEach((e) => removeEventListener(e, poke)); document.removeEventListener('visibilitychange', vis) }
  }, [guard])

  if (liveErr && !s) {
    const gone = liveErr.status === 404
    return (
      <Splash title={gone ? `没有房间 ${room}` : liveErr.status === 403 ? '说书人链接已失效' : '连不上服务器'}>
        <p>{gone ? '房间太久没人用，已经被清理了。' : liveErr.status === 403 ? '请用完整的说书人链接重新打开。' : '检查一下网络，页面会自动重试。'}</p>
        <a className="btn" href="#/">回首页</a>
      </Splash>
    )
  }
  if (!s) return <Splash loading />

  const p = s.pending
  const canAct = (x) => s.alive.includes(x)
  function clickSeat(x) {
    if (s.phase === 'night' && p.kind === 'target') {
      if (p.not_self && x === p.seat) return say('不能选自己')
      setSel((v) => (v.includes(x) ? v.filter((y) => y !== x) : p.count === 1 ? [x] : [...v, x].slice(-p.count)))
      return
    }
    if (s.phase === 'night' && p.kind === 'choose') {
      if (p.options.includes(x)) setSel([x])
      else say('这个座位不能选')
      return
    }
    if (s.phase === 'day' && s.current != null) {
      if (!canAct(x) && !s.ghost.includes(x)) return say(`${x} 号已经用掉了死者票`)
      setSel((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x]))
      return
    }
    if (s.phase === 'day' && mode) {
      if (sel.length === 0 && !canAct(x)) return say('死亡玩家不能提名 / 开枪')
      if (sel.length === 0 && mode === 'nominate' && s.nominators.includes(x)) return say('他今天已经提名过')
      if (sel.length === 1 && mode === 'nominate' && s.nominees.includes(x)) return say('他今天已经被提名过')
      setSel((v) => (v.length >= 2 ? [x] : [...v, x]))
      return
    }
    setSheet(x)
  }

  const header = (
    <header className="top">
      <div className="title">
        <a href="#/" title="回首页" aria-label="回首页"><Logo size={26} /></a>
        {s.phase === 'setup' ? '准备开局' : s.phase === 'over' ? '游戏结束'
          : `第 ${s.day} ${s.phase === 'night' ? '夜' : '天'}`}
        {s.phase !== 'setup' && <span className="sub">存活 {s.alive.length}/{s.n}</span>}
        <span className="sub">房间 <span className="room-big">{s.room}</span>{s.phase !== 'setup' && s.online.length > 0 ? ` · 在线 ${s.online.filter((x) => x <= s.n).length}/${s.n}` : ''}</span>
        {!connected && <span className="sub off" role="status">连接断开，正在重连…</span>}
      </div>
      <div className="tools">
        {s.phase !== 'setup' && <button className="ghost" onClick={undo} disabled={busy || s.events.length <= 1} title="撤销上一步"><Icon name="undo" size={16} />撤销</button>}
        {s.phase !== 'setup' && <button className={'ghost' + (showSolver ? ' on' : '')} onClick={() => setShowSolver((v) => !v)} title="好人视角下每个座位是恶魔的概率">好人视角</button>}
        <button className="ghost" onClick={() => setLinks(true)}><Icon name="link" size={16} />邀请</button>
        <button className="ghost" onClick={() => setTheme(night ? 'day' : 'night')} title="切换暗色 / 浅色（羊皮纸）界面">
          <Icon name={night ? 'moon' : 'sun'} size={16} />{night ? '暗色' : '浅色'}
        </button>
        <button className={'ghost' + (guard ? ' on' : '')} onClick={() => setGuard((g) => !g)} title="防偷看：切出页面或 30 秒无操作就遮住魔典" aria-pressed={guard}><Icon name="shield" size={16} />防偷看</button>
        {s.phase !== 'setup' && (confirmNew
          ? <button className="danger" onClick={async () => { setConfirmNew(false); setPlan({}); setSolve(null); await call('/api/st/new', {}) }}>再点一次确认</button>
          : <button className="ghost" onClick={() => { setConfirmNew(true); setTimeout(() => setConfirmNew(false), 3000) }}>新开一局</button>)}
      </div>
    </header>
  )

  let body
  if (s.phase === 'setup') {
    body = <Setup meta={meta} send={send} busy={busy} lobby={s.lobby} size={s.meta?.seats}
      onSize={(k) => api('/api/st/meta', { seats: k }).catch((e) => say(e.message))} kick={(x) => call('/api/st/kick', { seat: x })} invite={() => setLinks(true)} />
  } else {
    const panel = tab === 'board' ? <Board meta={meta} s={s} sendMany={sendMany} openSeat={setSheet} />
      : tab === 'log' ? <Log meta={meta} s={s} />
        : s.phase === 'night' ? <NightStep meta={meta} s={s} sel={sel} setSel={setSel} send={send} busy={busy} plan={plan} setPlan={setPlan} say={say} wake={() => call('/api/st/wake', {})} />
            : s.phase === 'day' ? <DayPanel key={s.current ?? 'free'} meta={meta} s={s} sel={sel} setSel={setSel} mode={mode} setMode={setMode} send={send} call={call} busy={busy} skew={skew} />
            : <Over meta={meta} s={s} />
    body = (
      <main className="layout">
        <Ring meta={meta} s={s} sel={sel} solve={showSolver && s.phase !== 'over' ? solve : null} onClick={clickSeat} onLong={setSheet}
          voting={s.phase === 'day' && s.current != null} skew={skew} />
        <aside className="panel">
          <nav className="tabs">
            <button className={tab === 'step' ? 'on' : ''} onClick={() => setTab('step')}>{s.phase === 'over' ? '结果' : '当前步骤'}</button>
            <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>信息板</button>
            <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>记录</button>
          </nav>
          {panel}
        </aside>
      </main>
    )
  }

  return (
    <div className={'app' + (veiled ? ' veiled' : '')}>
      <PhaseCurtain phase={phase} day={s.day} />
      {header}
      {body}
      {sheet && <SeatSheet meta={meta} s={s} seat={sheet} send={send} sendMany={sendMany} close={() => setSheet(null)} />}
      {links && <Links s={s} close={() => setLinks(false)} kick={(x) => call('/api/st/kick', { seat: x })} />}
      {toast && <div className="toast" role="status">{toast}</div>}
      {veiled && <button className="veil" onClick={() => setVeiled(false)}><Icon name="shield" size={40} />魔典已遮住，点一下继续</button>}
    </div>
  )
}

function Log({ meta, s }) {
  return (
    <div className="card log">
      <h3>操作记录（{s.events.length}）</h3>
      <ol reversed>
        {[...s.events].reverse().map((e, i) => <li key={i}>{eventText(meta, e, s.names)}</li>)}
      </ol>
    </div>
  )
}

function Over({ meta, s }) {
  return (
    <div className={'card over ' + s.winner}>
      <h2>{s.winner === 'good' ? '好人胜利' : '邪恶胜利'}</h2>
      <p>{s.win_reason}</p>
      <ul className="reveal">
        {Object.entries(s.roles).map(([x, r]) => <li key={x}>{seatName(s.names, +x)}：<b className={meta.roles[r].team}>{cn(meta, r)}</b>{r === 'drunk' ? `（以为是${cn(meta, s.drunk_as)}）` : ''}</li>)}
      </ul>
      <p className="muted">判错了可以撤销最后一步接着玩。点“新开一局”会保留所有人的座位，重新发身份。</p>
      <RecReview meta={meta} s={s} />
    </div>
  )
}

const INTENT_CN = { balance: '平衡', frame: '诬陷', protect: '保护恶魔', help: '给好人甜头' }

// 复盘：每次推荐的意图、模型、最后给出的信息
function RecReview({ meta, s }) {
  const recs = s.recs || []
  const asked = recs.filter((r) => r.candidates)
  if (!asked.length) return null
  const chosen = Object.fromEntries(recs.filter((r) => r.chosen).map((r) => [r.event_index, r.chosen]))
  return (
    <details className="review" open>
      <summary>推荐复盘（{asked.length} 次）</summary>
      <ol>
        {asked.map((r, i) => {
          const given = s.events.slice(r.event_index).find((e) => e.t === 'step' && e.info)
          const c = chosen[r.event_index]
          const it = r.intent || {}
          return (
            <li key={i}>
              <b>{INTENT_CN[it.kind] || it.kind}{it.seat ? ` ${it.seat}号` : ''}</b>{it.text ? `「${it.text}」` : ''}
              <span className="tag">{meta.models[r.model] || '搜索'}</span>
              {c ? <span className="tag model">{c.index >= 0 ? `采用第 ${c.index + 1} 张` : '采用手动方案'}</span> : <span className="tag">未采用卡片</span>}
              {given && <div className="muted small">实际给出：{eventText(meta, given, s.names)}</div>}
            </li>
          )
        })}
      </ol>
    </details>
  )
}
