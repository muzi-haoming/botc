import { useCallback, useEffect, useRef, useState } from 'react'
import { loadEvents, req, resetGameId, saveEvents, telemetry } from './api.js'
import Ring from './Ring.jsx'
import Setup from './Setup.jsx'
import NightStep from './NightStep.jsx'
import DayPanel from './DayPanel.jsx'
import SeatSheet from './SeatSheet.jsx'
import ShowCard from './ShowCard.jsx'
import { cn, eventText, seatName } from './util.js'
import Icon, { Logo } from './Icon.jsx'
import { Splash, PhaseCurtain } from './ui.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'

export default function Storyteller({ meta }) {
  const [s, setS] = useState(null)
  const [initErr, setInitErr] = useState(null)
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState([])
  const [mode, setMode] = useState(null) // 白天：nominate / slayer
  const [sheet, setSheet] = useState(null)
  const [showCard, setShowCard] = useState(null)
  const [tab, setTab] = useState('step')
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('botc_theme') === 'day' ? 'day' : 'night' } catch { return 'night' } })
  const [plan, setPlan] = useState({}) // 推荐方案后续信息位预填 {座位: 信息}
  const [veiled, setVeiled] = useState(false)
  const [confirmNew, setConfirmNew] = useState(false)
  const uploadedOver = useRef(false)
  const toastTimer = useRef(null)

  const say = useCallback((msg) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  // 启动时从 localStorage 恢复上次未结束的对局
  useEffect(() => {
    document.title = '钟楼魔典 · 血染钟楼说书人助手'
    const saved = loadEvents()
    req('/api/state', { events: saved })
      .then((d) => setS(d))
      .catch(() => {
        saveEvents([])
        req('/api/state', { events: [] }).then(setS).catch((e) => setInitErr(e.message))
      })
  }, [])

  const night = theme === 'night'
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('botc_theme', theme) } catch { /* 隐私模式 */ }
  }, [theme])

  // 切出页面自动遮住魔典（取消 30s 强制定时干扰，随时可点顶部一键遮罩）
  useEffect(() => {
    const vis = () => { if (document.hidden) setVeiled(true) }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])

  // 对局结束时自动异步归档到数据湖
  useEffect(() => {
    if (s?.phase === 'over' && !uploadedOver.current && s.events?.length > 1) {
      uploadedOver.current = true
      telemetry('/api/telemetry/game', { events: s.events, meta: { reason: 'over' } })
    }
  }, [s?.phase, s?.events])

  function applyState(d) {
    saveEvents(d.events || [])
    setS(d)
    setSel([])
    setMode(null)
  }

  async function send(ev) {
    setBusy(true)
    try {
      const d = await req('/api/apply', { events: s.events || [], event: ev })
      applyState(d)
      return true
    } catch (e) {
      say(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function undo() {
    if (!s?.events || s.events.length <= 1) return
    setBusy(true)
    try {
      const prev = s.events.slice(0, -1)
      const d = await req('/api/state', { events: prev })
      applyState(d)
    } catch (e) {
      say(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function newGame() {
    if (s?.events?.length > 1 && !uploadedOver.current) {
      telemetry('/api/telemetry/game', { events: s.events, meta: { reason: 'reset' } })
    }
    setConfirmNew(false)
    setPlan({})
    setShowCard(null)
    uploadedOver.current = false
    resetGameId()
    saveEvents([])
    const d = await req('/api/state', { events: [] })
    applyState(d)
  }

  // 逐个全屏亮屏发身份（1 -> n 号）
  function startDealCards(startSeat = 1) {
    if (!s || s.phase === 'setup') return
    const showSeat = (x) => {
      setShowCard({
        type: 'role',
        seat: x,
        onNext: x < s.n ? () => showSeat(x + 1) : null,
        nextLabel: x < s.n ? `下一位（${x + 1} 号）` : null,
      })
    }
    showSeat(startSeat)
  }

  if (initErr && !s) {
    return <Splash title="连不上服务器"><p>{initErr}</p></Splash>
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
      </div>
      <div className="tools">
        {s.phase !== 'setup' && <button className="ghost" onClick={() => startDealCards(1)} title="逐个全屏亮屏给玩家看身份"><Icon name="eye" size={16} />逐个发身份</button>}
        {s.phase !== 'setup' && <button className="ghost" onClick={undo} disabled={busy || s.events.length <= 1} title="撤销上一步"><Icon name="undo" size={16} />撤销</button>}
        {s.phase !== 'setup' && <button className="ghost" onClick={() => setVeiled(true)} title="一键遮住魔典，防止旁人偷看"><Icon name="shield" size={16} />遮住魔典</button>}
        <button className="ghost" onClick={() => setTheme(night ? 'day' : 'night')} title="切换暗色 / 浅色（羊皮纸）界面">
          <Icon name={night ? 'moon' : 'sun'} size={16} />{night ? '暗色' : '浅色'}
        </button>
        {s.phase !== 'setup' && (confirmNew
          ? <button className="danger" onClick={newGame}>再点一次确认</button>
          : <button className="ghost" onClick={() => { setConfirmNew(true); setTimeout(() => setConfirmNew(false), 3000) }}>新开一局</button>)}
      </div>
    </header>
  )

  let body
  if (s.phase === 'setup') {
    body = <Setup meta={meta} send={send} busy={busy} />
  } else {
    const panel = tab === 'log' ? <Log meta={meta} s={s} />
      : s.phase === 'night' ? <NightStep meta={meta} s={s} sel={sel} setSel={setSel} send={send} busy={busy} plan={plan} setPlan={setPlan} say={say} onShow={setShowCard} />
        : s.phase === 'day' ? <DayPanel key={s.current ?? 'free'} meta={meta} s={s} sel={sel} setSel={setSel} mode={mode} setMode={setMode} send={send} busy={busy} />
          : <Over meta={meta} s={s} />
    body = (
      <main className="layout">
        <Ring meta={meta} s={s} sel={sel} onClick={clickSeat} onLong={setSheet}
          voting={s.phase === 'day' && s.current != null} />
        <aside className="panel ornate-box">
          <CornerFiligree />
          <div className="panel-phase-head">
            <div className="panel-phase-title">
              {s.phase === 'over' ? '对局结束' : `第 ${s.day} ${s.phase === 'night' ? '夜' : '天'}`}
            </div>
            <div className="panel-phase-sub">暗流涌动 · {s.n} 人局 · 存活 {s.alive.length} 人</div>
            <OrnamentDivider />
          </div>
          <nav className="tabs">
            <button className={tab === 'step' ? 'on' : ''} onClick={() => setTab('step')}>{s.phase === 'over' ? '结果' : '当前步骤'}</button>
            <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>操作记录</button>
          </nav>
          {panel}
        </aside>
      </main>
    )
  }

  return (
    <div className={'app' + (veiled ? ' veiled' : '')}>
      <PhaseCurtain phase={s.phase} day={s.day} />
      {header}
      {body}
      <footer className="foot-note">暗流涌动线下电子魔典 · 对局与推荐记录将匿名保存，用于改进 AI 说书人助手</footer>
      {sheet && <SeatSheet meta={meta} s={s} seat={sheet} onShowRole={(x) => setShowCard({ type: 'role', seat: x })} close={() => setSheet(null)} />}
      {showCard && <ShowCard meta={meta} s={s} card={showCard} close={() => setShowCard(null)} />}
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
  const initRoles = s.events?.[0]?.roles || []
  return (
    <div className={'card over ' + s.winner}>
      <h2>{s.winner === 'good' ? '好人胜利' : '邪恶胜利'}</h2>
      <p>{s.win_reason}</p>
      <ul className="reveal">
        {Object.entries(s.roles).map(([x, r]) => {
          const orig = initRoles[+x - 1] || r
          return (
            <li key={x}>
              {seatName(s.names, +x)}：<b className={meta.roles[orig].team}>{cn(meta, orig)}</b>
              {orig === 'drunk' && `（以为是${cn(meta, s.drunk_as)}）`}
              {orig !== r && `（后成为${cn(meta, r)}）`}
            </li>
          )
        })}
      </ul>
      <p className="muted">判错了可以撤销最后一步接着玩。点顶部「新开一局」重新发牌。</p>
    </div>
  )
}
