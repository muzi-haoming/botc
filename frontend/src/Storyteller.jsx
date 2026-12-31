import { useCallback, useEffect, useRef, useState } from 'react'
import { clientId, createRoom, getRoom, req, resetRoomGame, saveRoomState, telemetry } from './api.js'
import Ring from './Ring.jsx'
import Setup from './Setup.jsx'
import NightStep from './NightStep.jsx'
import DayPanel from './DayPanel.jsx'
import SeatSheet from './SeatSheet.jsx'
import ShowCard from './ShowCard.jsx'
import DealDraw from './DealDraw.jsx'
import { cn, EDITION_CN, eventText, seatName, teamOf } from './util.js'
import Icon, { Logo } from './Icon.jsx'
import { Splash, PhaseCurtain } from './ui.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import FeedbackModal from './FeedbackModal.jsx'

export default function Storyteller({ meta, roomId }) {
  const [s, setS] = useState(null)
  const [gid, setGid] = useState(() => getRoom(roomId)?.gameId || roomId)
  const [initErr, setInitErr] = useState(null)
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState([])
  const [mode, setMode] = useState(null) // 白天：nominate / slayer
  const [sheet, setSheet] = useState(null)
  const [showCard, setShowCard] = useState(null)
  const [drawOpen, setDrawOpen] = useState(false)
  const [tab, setTab] = useState('step')
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('botc_theme') === 'day' ? 'day' : 'night' } catch { return 'night' } })
  const [plan, setPlan] = useState({})
  const [veiled, setVeiled] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [openMenu, setOpenMenu] = useState(null) // 'deal' | 'more' | null
  const [fbOpen, setFbOpen] = useState(false)
  const uploadedOver = useRef(false)
  const toastTimer = useRef(null)
  const toolsRef = useRef(null)

  const say = useCallback((msg) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  // 启动时从本地房间列表恢复该房间的事件序列
  useEffect(() => {
    document.title = `房间 ${roomId} · TaTa 钟楼魔典`
    const rec = getRoom(roomId)
    const saved = rec?.events || []
    if (rec?.gameId) setGid(rec.gameId)
    req('/api/state', { events: saved })
      .then((d) => {
        saveRoomState(roomId, d)
        setS(d)
      })
      .catch(() => {
        req('/api/state', { events: [] }).then((d) => {
          saveRoomState(roomId, d)
          setS(d)
        }).catch((e) => setInitErr(e.message))
      })
  }, [roomId])

  const night = theme === 'night'
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('botc_theme', theme) } catch { /* 隐私模式 */ }
  }, [theme])

  // 切出页面自动遮住魔典
  useEffect(() => {
    const vis = () => { if (document.hidden) setVeiled(true) }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])

  // 点击顶栏外部或按 Esc 自动关闭下拉菜单
  useEffect(() => {
    if (!openMenu) return
    const onDown = (e) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target)) {
        setOpenMenu(null)
        setConfirmReset(false)
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null)
        setConfirmReset(false)
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  // 对局结束时自动异步归档到数据湖
  useEffect(() => {
    if (s?.phase === 'over' && !uploadedOver.current && s.events?.length > 1) {
      uploadedOver.current = true
      telemetry('/api/telemetry/game', { events: s.events, meta: { reason: 'over', room_id: roomId } }, gid)
    }
  }, [s?.phase, s?.events, roomId, gid])

  function applyState(d) {
    saveRoomState(roomId, d)
    setS(d)
    setSel([])
    setMode(null)
  }

  async function send(ev) {
    setBusy(true)
    try {
      const d = await req('/api/apply', {
        events: s.events || [],
        event: ev,
        game_id: gid,
        client_id: clientId(),
        room_id: roomId,
      })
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

  // 在当前房间重新发牌（覆盖本房间）
  async function restartHere() {
    if (s?.events?.length > 1 && !uploadedOver.current) {
      telemetry('/api/telemetry/game', { events: s.events, meta: { reason: 'reset', room_id: roomId } }, gid)
    }
    setConfirmReset(false)
    setPlan({})
    setShowCard(null)
    uploadedOver.current = false
    const nextGid = resetRoomGame(roomId)
    setGid(nextGid)
    const d = await req('/api/state', { events: [] })
    applyState(d)
  }

  // 新建一个独立房间（保留当前局不覆盖，可随时回首页切换或复盘）
  function openNewRoom() {
    const nr = createRoom()
    location.hash = `#/room/${nr.id}`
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

  // 线下盲抽完成后，按玩家实抽顺序重新应用 setup 事件（仅首夜未推进步骤前生效）
  async function applyBlindDraw(nextRoles, nextRh, nextTwin) {
    if (!s?.events?.length) return
    const baseSetup = { ...s.events[0], roles: nextRoles }
    if (baseSetup.red_herring != null && nextRh) baseSetup.red_herring = nextRh
    if (baseSetup.evil_twin_good != null && nextTwin) baseSetup.evil_twin_good = nextTwin
    setBusy(true)
    try {
      const d = await req('/api/apply', {
        events: [],
        event: baseSetup,
        game_id: gid,
        client_id: clientId(),
        room_id: roomId,
      })
      applyState(d)
      say('已按玩家盲抽结果锁定魔典座位！')
    } catch (e) {
      say(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (initErr && !s) {
    return <Splash title="连不上服务器"><p>{initErr}</p></Splash>
  }
  if (!s) return <Splash loading />

  const p = s.pending
  const canAct = (x) => s.alive.includes(x)
  function clickSeat(x) {
    if (s.phase === 'night' && p.kind === 'target') {
      if (p.count === 0) return setSheet(x)
      if (p.not_self && x === p.seat) return say('不能选自己')
      if (p.alive_only && !canAct(x)) return say('只能选择存活玩家')
      if (p.dead_only && canAct(x)) return say('只能选择已死亡玩家')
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
    if (s.phase === 'day' && (mode === 'nominate' || mode === 'slayer')) {
      if (sel.length === 0 && !canAct(x)) return say('死亡玩家不能提名 / 开枪')
      if (sel.length === 0 && mode === 'nominate' && s.nominators.includes(x)) return say('他今天已经提名过')
      if (sel.length === 1 && mode === 'nominate' && s.nominees.includes(x)) return say('他今天已经被提名过')
      setSel((v) => (v.length >= 2 ? [x] : [...v, x]))
      return
    }
    setSheet(x)
  }

  const canBlindDraw = s.phase !== 'setup' && s.events.length <= 1
  const header = (
    <header className="top">
      <div className="title">
        <a href="#/" title="回首页查看所有房间" aria-label="回首页"><Logo size={22} /></a>
        {s.phase === 'setup' ? '准备开局' : s.phase === 'over' ? '游戏结束'
          : `第 ${s.day} ${s.phase === 'night' ? '夜' : '天'}`}
        <span className="sub">房间 <span className="room-big">{roomId}</span></span>
        {s.phase !== 'setup' && <span className="sub">存活 {s.alive.length}/{s.n}</span>}
      </div>
      <div className="tools" ref={toolsRef}>
        {s.phase !== 'setup' && (
          <>
            <div className="tb-menu-wrap">
              <button
                type="button"
                className={'tb-lite' + (openMenu === 'deal' ? ' open' : '')}
                aria-expanded={openMenu === 'deal'}
                aria-haspopup="menu"
                onClick={() => { setConfirmReset(false); setOpenMenu((m) => (m === 'deal' ? null : 'deal')) }}
              >
                <Icon name="eye" size={15} />发身份<Icon name="chev" size={12} />
              </button>
              {openMenu === 'deal' && (
                <div className="tb-dropdown" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="tb-mitem"
                    disabled={!canBlindDraw}
                    onClick={() => { setOpenMenu(null); setDrawOpen(true) }}
                  >
                    <Icon name="dice" size={16} />
                    <span>
                      <b>线下盲抽</b>
                      <small>{canBlindDraw ? '传平板让玩家翻牌定座' : '仅首夜推进前可用'}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="tb-mitem"
                    onClick={() => { setOpenMenu(null); startDealCards(1) }}
                  >
                    <Icon name="eye" size={16} />
                    <span>
                      <b>逐个亮屏发身份</b>
                      <small>按座号依次向玩家展示</small>
                    </span>
                  </button>
                </div>
              )}
            </div>
            <button type="button" className="tb-lite" onClick={undo} disabled={busy || s.events.length <= 1} title="撤销上一步">
              <Icon name="undo" size={15} />撤销
            </button>
            <span className="tsep" aria-hidden="true" />
            <button type="button" className="tb-veil" onClick={() => { setOpenMenu(null); setVeiled(true) }} title="一键遮住魔典，防止旁人偷看">
              <Icon name="shield" size={15} />遮住魔典
            </button>
            <span className="tsep" aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          className="tb-icon"
          onClick={() => setTheme(night ? 'day' : 'night')}
          title={night ? '切换到浅色羊皮纸模式' : '切换到暗色黑夜模式'}
          aria-label={night ? '切换到浅色模式' : '切换到暗色模式'}
        >
          <Icon name={night ? 'moon' : 'sun'} size={16} />
        </button>
        <div className="tb-menu-wrap">
          <button
            type="button"
            className={'tb-icon' + (openMenu === 'more' ? ' open' : '')}
            aria-expanded={openMenu === 'more'}
            aria-haspopup="menu"
            title="更多房间操作"
            aria-label="更多房间操作"
            onClick={() => { setConfirmReset(false); setOpenMenu((m) => (m === 'more' ? null : 'more')) }}
          >
            <Icon name="more" size={16} />
          </button>
          {openMenu === 'more' && (
            <div className="tb-dropdown" role="menu">
              <button type="button" role="menuitem" className="tb-mitem" onClick={() => { setOpenMenu(null); openNewRoom() }}>
                <Icon name="plus" size={15} />
                <span>
                  <b>新开房间</b>
                  <small>保留当前局，另开一个新房间</small>
                </span>
              </button>
              {s.phase !== 'setup' && (
                <>
                  <div className="tb-mdiv" />
                  {confirmReset ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="tb-mitem danger-confirm"
                      onClick={() => { setOpenMenu(null); restartHere() }}
                    >
                      <Icon name="warn" size={15} />
                      <span>
                        <b>确认重开本局？</b>
                        <small>将清空本局进度并重新发牌</small>
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="tb-mitem danger-item"
                      onClick={() => setConfirmReset(true)}
                    >
                      <Icon name="refresh" size={15} />
                      <span>
                        <b>重开本局</b>
                        <small>清空当前进度，重新发牌</small>
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )

  let body
  if (s.phase === 'setup') {
    body = <Setup meta={meta} send={send} busy={busy} />
  } else {
    const edName = EDITION_CN[s.edition || 'tb'] || '暗流涌动'
    const panel = tab === 'log' ? <Log meta={meta} s={s} />
      : s.phase === 'night' ? <NightStep meta={meta} s={s} gid={gid} sel={sel} setSel={setSel} send={send} busy={busy} plan={plan} setPlan={setPlan} say={say} onShow={setShowCard} />
        : s.phase === 'day' ? <DayPanel key={s.current ?? 'free'} meta={meta} s={s} gid={gid} sel={sel} setSel={setSel} mode={mode} setMode={setMode} send={send} busy={busy} onShow={setShowCard} />
          : <Over meta={meta} s={s} onNewRoom={openNewRoom} onRestart={restartHere} />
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
            <div className="panel-phase-sub">房间 {roomId} · {edName} · {s.n} 人局 · 存活 {s.alive.length} 人</div>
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
      <footer className="foot-note">
        TaTa · 钟楼魔典 ·{' '}
        <button type="button" className="link-btn" onClick={() => setFbOpen(true)}>遇到问题或有建议？点此反馈</button>
      </footer>
      {sheet && <SeatSheet meta={meta} s={s} seat={sheet} send={send} busy={busy} onShowRole={(x) => setShowCard({ type: 'role', seat: x })} close={() => setSheet(null)} />}
      {showCard && <ShowCard meta={meta} s={s} card={showCard} close={() => setShowCard(null)} />}
      {drawOpen && s.phase !== 'setup' && <DealDraw meta={meta} s={s} onApplyRoles={applyBlindDraw} close={() => setDrawOpen(false)} />}
      {fbOpen && <FeedbackModal close={() => setFbOpen(false)} page="room" roomId={roomId} gameId={gid} events={s.events} />}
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

function Over({ meta, s, onNewRoom, onRestart }) {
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
              {seatName(s.names, +x)}：<b className={teamOf(meta, orig)}>{cn(meta, orig)}</b>
              {orig === 'drunk' && `（以为是${cn(meta, s.drunk_as)}）`}
              {orig === 'lunatic' && `（以为是${cn(meta, s.lunatic_as)}）`}
              {orig !== r && `（后成为${cn(meta, r)}）`}
            </li>
          )
        })}
      </ul>
      <div className="row wrap">
        <button className="primary" onClick={onNewRoom}>再来一局（新建房间）</button>
        <button className="ghost" onClick={onRestart}>在当前房间重开</button>
      </div>
      <p className="muted small">误判可点顶部「撤销」返回上一步。</p>
    </div>
  )
}
