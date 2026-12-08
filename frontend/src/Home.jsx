import { useEffect, useState } from 'react'
import { forgetRoom, forgetSeat, myRooms, mySeats, rememberRoom, req } from './api.js'
import Icon, { Logo } from './Icon.jsx'
import { seatPos } from './Square.jsx'
import Companion from './Companion.jsx'
import { TEAM_CN } from './util.js'

const STEPS = [
  ['建房，发链接', '说书人创建房间，把邀请链接发到群里。语音用你们平时的软件，腾讯会议、KOOK、Discord 都行。'],
  ['入座，发身份', '玩家打开链接选座位、填昵称，不用注册。开局后每个人的手机上弹出自己的身份，按住才显示。'],
  ['夜晚', '轮到谁，谁的手机亮起来选目标。说书人确认后，投毒、保护、击杀、传位由系统结算。'],
  ['白天', '玩家在手机上申请提名。投票时指针绕场一圈，走过谁，谁的举手就锁定。'],
]
const HELPS = [
  ['规则自动结算', '醉酒与中毒、僧侣保护、士兵免疫、红唇女郎接任、圣徒与贞洁者，都按规则算好。规则写明由说书人决定的地方才来问你，每一步都能撤销。'],
  ['给假信息有参谋', '该给酒鬼和中毒的人什么信息？说一句你的意图，比如“诬陷 5 号”，会得到三套方案，以及好人眼里每个人是恶魔的可能性会怎么变。'],
  ['每个人只看得到自己的', '身份、夜里得到的信息、邪恶队友，都由服务器按座位过滤后才发到手机上。'],
  ['面对面也能用', '线下局里说书人拿平板当魔典，玩家扫自己座位的码看身份和信息。'],
]
const ago = (t) => {
  const m = (Date.now() - t) / 60000
  return m < 60 ? '刚刚' : m < 1440 ? `${Math.floor(m / 60)} 小时前` : `${Math.floor(m / 1440)} 天前`
}

// 首页：说书人建房 / 玩家输房间号 / 回到之前的房间
export default function Home({ meta }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [rooms, setRooms] = useState(myRooms)
  const [seats, setSeats] = useState(mySeats)
  useEffect(() => { document.documentElement.dataset.theme = 'night'; document.title = '钟楼魔典' }, [])

  async function create() {
    setBusy(true); setErr(null)
    try {
      const r = await req('/api/rooms', {})
      rememberRoom(r.room, r.st_token)
      location.hash = `#/r/${r.room}/st`
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const go = (e) => {
    e.preventDefault()
    if (/^[A-Z0-9]{6}$/.test(code)) location.hash = `#/r/${code}`
    else setErr('房间号是 6 位字母或数字，问说书人要一下')
  }
  // 整条邀请链接粘贴进来也认
  const onCode = (v) => {
    const m = v.match(/#\/r\/([A-Za-z0-9]{6})(\/\S*)?/)
    if (m) { location.hash = m[0]; return }
    setCode(v.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)); setErr(null)
  }

  return (
    <div className="home">
      <header className="home-top">
        <span className="brand"><Logo size={26} />钟楼魔典</span>
        <a href="#roles">角色</a>
      </header>

      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>钟声一响，<br />全镇闭眼</h1>
            <p className="omen">夜幕落下，有人醒来，有人再也没有醒来。</p>
            <p className="lede">《血染钟楼》暗流涌动的电子魔典。说书人建一个房间，把链接发到群里，5 到 15 个人用手机入座就能开局。</p>
            <div className="hero-actions">
              <button className="primary big" disabled={busy} onClick={create}>{busy ? '正在创建…' : '创建房间'}</button>
              <form className="join-form" onSubmit={go}>
                <input className="code" placeholder="房间号" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                  onChange={(e) => onCode(e.target.value)} aria-label="房间号" aria-invalid={!!err} />
                <button type="submit" disabled={!code}>加入</button>
              </form>
            </div>
            {err && <p className="warn" role="alert">{err}</p>}
            {(rooms.length > 0 || seats.length > 0) && (
              <ul className="resume" aria-label="之前的房间">
                {seats.map((x) => (
                  <li key={'p' + x.room}>
                    <a href={`#/r/${x.room}/p/${x.seat}?k=${x.token}`}><b>{x.room}</b><span>回到 {x.seat} 号座位</span></a>
                    <button className="ghost icon-btn" title="从列表里移除" aria-label={`移除 ${x.room}`}
                      onClick={() => { forgetSeat(x.room, x.seat); setSeats(mySeats()) }}><Icon name="x" size={14} /></button>
                  </li>
                ))}
                {rooms.map((r) => (
                  <li key={'s' + r.id}>
                    <a href={`#/r/${r.id}/st`}><b>{r.id}</b><span>我是说书人 · {ago(r.at)}</span></a>
                    <button className="ghost icon-btn" title="从列表里移除（房间还在，说书人链接仍然有效）" aria-label={`移除 ${r.id}`}
                      onClick={() => { forgetRoom(r.id); setRooms(myRooms()) }}><Icon name="x" size={14} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ClockDemo />
        </section>

        <section className="band">
          <h2>一局怎么进行</h2>
          <ol className="steps">
            {STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
        </section>

        <section className="band">
          <h2>说书人省下的事</h2>
          <dl className="helps">
            {HELPS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
          </dl>
        </section>

        <section className="band" id="roles">
          <h2>暗流涌动的 {Object.keys(meta.roles).length} 个角色</h2>
          <div className="almanac">
            {Object.entries(meta.teams).map(([t, rs]) => (
              <div key={t} className={'team ' + t}>
                <h3>{TEAM_CN[t]}<span>{rs.length}</span></h3>
                <dl>{rs.map((x) => <div key={x}><Companion still role={x} team={t} size={46} className="calm" /><dt>{meta.roles[x].cn}</dt><dd>{meta.roles[x].ability}</dd></div>)}</dl>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="home-foot">
        <p>非官方的玩家自制工具。《血染钟楼》（Blood on the Clocktower）及其角色的版权归 The Pandemonium Institute 所有。</p>
      </footer>
    </div>
  )
}

// 首页右侧：一轮时钟投票的演示，和游戏里玩家看到的广场是同一套样式
const NAMES = ['阿澈', '木木', '老陈', '小满', '七七', '大鱼', '栗子', '南风', '阿宁', '豆包', '青山', '十一']
const HANDS = [9, 10, 12, 2, 3, 5]
function ClockDemo() {
  const n = NAMES.length
  const target = 7
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [t, setT] = useState(still ? n : -4) // <0 举手阶段；0..n-1 指针在走；>=n 结果
  useEffect(() => {
    if (still) return
    const id = setInterval(() => setT((x) => (x >= n + 5 ? -4 : x + 1)), 650)
    return () => clearInterval(id)
  }, [still, n])
  const order = Array.from({ length: n }, (_, i) => ((target + i) % n) + 1)
  const up = HANDS.filter((_, i) => t >= 0 || i < (t + 5) * 2)
  const idx = Math.min(Math.max(t, 0), n - 1)
  return (
    <div className="demo" aria-hidden="true">
      <div className="dial" />
      <div className="ring square">
        <div className="center">
          <div className="big">对 {target} 号投票</div>
          <div className="muted">{t >= n ? `${HANDS.length} 票，处决` : `${up.length} 人举手，处决需 6`}</div>
        </div>
        {t >= 0 && <div className="needle" style={{ transform: `translate(-50%, -100%) rotate(${((order[0] - 1 + idx) / n) * 360}deg)` }} />}
        {NAMES.map((nm, i) => {
          const x = i + 1
          const { left, top } = seatPos(i, n)
          const locked = t > order.indexOf(x)
          return (
            <div key={x} className={'seat pub small' + (x === target ? ' nominee' : '') + (x === 4 ? ' dead' : '')} style={{ left, top }}>
              <span className="num">{x}</span>
              <span className="name big-name">{nm}</span>
              {up.includes(x) && <span className={'hand' + (locked ? ' locked' : '')}><Icon name="hand" size={16} /></span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
