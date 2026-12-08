import { useEffect, useState } from 'react'
import { req, saveSeat, seatsIn, store } from './api.js'
import { Splash } from './ui.jsx'

// 进房：选一个空座位、填昵称。之后令牌存在浏览器里，断线重开直接回到自己的座位。
export default function Join({ room }) {
  const [lobby, setLobby] = useState(null)
  const [err, setErr] = useState(null)
  const [seat, setSeat] = useState(null)
  const [name, setName] = useState(() => store.get('botc_name') || '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = 'night'
    document.title = `房间 ${room} · 钟楼魔典`
    let live = true
    const load = () => req(`/api/r/${room}/lobby`).then((d) => { if (live) { setLobby(d); setErr((e) => (e?.load ? null : e)) } })
      .catch((e) => live && setErr(Object.assign(e, { load: true })))
    load()
    const t = setInterval(load, 3000)
    return () => { live = false; clearInterval(t) }
  }, [room])
  // 选中的座位被别人抢先坐了：取消选择
  useEffect(() => { if (seat && lobby?.seats[seat]) setSeat(null) }, [lobby, seat])

  async function join(e) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      const r = await req(`/api/r/${room}/join`, { seat, name: name.trim() })
      store.set('botc_name', name.trim())
      saveSeat(room, { seat: r.seat, token: r.token })
      location.replace(`#/r/${room}/p/${r.seat}?k=${r.token}`)
    } catch (e2) {
      setErr(e2)
      req(`/api/r/${room}/lobby`).then(setLobby).catch(() => {})
    } finally { setBusy(false) }
  }

  if (err && !lobby) {
    return (
      <Splash title={err.status === 404 ? `没有房间 ${room}` : '连不上服务器'}>
        <p>{err.status === 404 ? '房间号可能输错了，或者房间太久没人用已经被清理。' : '检查一下网络，页面会自动重试。'}</p>
        <a className="btn" href="#/">回首页</a>
      </Splash>
    )
  }
  if (!lobby) return <Splash loading />
  if (lobby.phase !== 'setup') {
    return (
      <Splash title="这个房间已经开局">
        <p>开局后不能自己选座。如果你是这一局的玩家，请说书人把你座位的链接发给你；想玩下一局，等这局结束后再打开这个页面。</p>
        <a className="btn" href="#/">回首页</a>
      </Splash>
    )
  }
  const taken = lobby.seats
  const mine = seatsIn(room).filter((x) => taken[x.seat])
  return (
    <main className="player join">
      <header className="p-head">
        <h1>房间 <span className="room-big">{room}</span></h1>
        <span className="status">已入座 {Object.keys(taken).length} 人</span>
      </header>
      {mine.length > 0 && (
        <section className="card mine">
          <h2>你已经在这个房间里</h2>
          <div className="row wrap">
            {mine.map((x) => <a key={x.seat} className="btn primary" href={`#/r/${room}/p/${x.seat}?k=${x.token}`}>回到 {x.seat} 号 {taken[x.seat]}</a>)}
          </div>
          <p className="muted small">想在这台设备上再加一个玩家（比如一个人开多个窗口试玩，或者几个人共用一台平板），在下面再选一个座位就行，原来的座位不受影响。</p>
        </section>
      )}
      <form className="card" onSubmit={join}>
        <h2>{mine.length ? '再占一个座位' : '选一个座位'}</h2>
        <p className="muted small">座位顺时针排成一圈，邻座关系会影响游戏。按你们在语音里约定的顺序坐。</p>
        <div className="seat-pick" role="radiogroup" aria-label="座位">
          {Array.from({ length: lobby.max }, (_, i) => i + 1).map((x) => (
            <button type="button" key={x} className={'pick' + (seat === x ? ' on' : '') + (taken[x] ? ' taken' : '')}
              disabled={!!taken[x]} onClick={() => setSeat(x)} role="radio" aria-checked={seat === x}>
              <b>{x}</b><span>{taken[x] || '空'}</span>
            </button>
          ))}
        </div>
        <label className="field">昵称
          <input value={name} maxLength={16} placeholder="大家在语音里怎么叫你" autoComplete="nickname" enterKeyHint="go"
            onChange={(e) => setName(e.target.value)} />
        </label>
        {err && <p className="warn" role="alert">{err.message}</p>}
        <button className="primary big wide" disabled={busy || !seat || !name.trim()}>
          {busy ? '正在入座…' : !seat ? '先选一个座位' : !name.trim() ? '填上昵称' : `坐到 ${seat} 号`}
        </button>
      </form>
    </main>
  )
}
