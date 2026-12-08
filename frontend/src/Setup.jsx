import { useEffect, useMemo, useRef, useState } from 'react'
import { cn, isEvil, randomDeal, TEAM_CN } from './util.js'
import Icon from './Icon.jsx'
import Companion, { ST_LINES } from './Companion.jsx'

// 上一局填的名字只在同一个房间里沿用（新开一局不用重填）；新房间从空白开始，不带出别的房间的名字
const nameKey = () => 'botc_setup_names_' + (location.hash.match(/\/r\/(\w+)/)?.[1] || '')

// size / onSize：人数存在房间里，玩家进房页只显示这么多座位
export default function Setup({ meta, send, busy, lobby = {}, kick, invite, size, onSize }) {
  const seated = Object.keys(lobby).map(Number).sort((a, b) => a - b)
  const [n, setN] = useState(() => size || Math.max(5, seated.at(-1) || 7))
  useEffect(() => { if (size !== n) onSize(n) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [names, setNames] = useState(() => {
    if (seated.length) return Array.from({ length: 15 }, (_, i) => lobby[i + 1] || '')
    try { return (JSON.parse(localStorage.getItem(nameKey())) || []).map((x, i) => (x === `${i + 1}号` ? '' : x)) } catch { return [] }
  })
  const [roles, setRoles] = useState(() => randomDeal(meta, 7))
  const [drunkAs, setDrunkAs] = useState('')
  const [rh, setRh] = useState('')
  const [bluffs, setBluffs] = useState([])
  const [err, setErr] = useState(null)

  const goodNotInPlay = (rs) => [...meta.teams.townsfolk, ...meta.teams.outsider].filter((r) => !rs.includes(r) && r !== 'drunk')
  function deal(k = n) {
    const rs = randomDeal(meta, k)
    setRoles(rs)
    const tfFree = meta.teams.townsfolk.filter((r) => !rs.includes(r))
    const da = rs.includes('drunk') ? tfFree[Math.floor(Math.random() * tfFree.length)] : ''
    setDrunkAs(da)
    const good = rs.map((r, i) => [r, i + 1]).filter(([r]) => !isEvil(meta, r)).map(([, i]) => i)
    setRh(good[Math.floor(Math.random() * good.length)] || '')
    setBluffs(goodNotInPlay([...rs, da]).sort(() => Math.random() - 0.5).slice(0, 3))
  }
  useEffect(() => { deal(n) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 有人进房占座：名字自动填上（不覆盖说书人手动改过的）。人数由说书人定，服务端不让玩家坐到 n 号之后
  const lobbyKey = JSON.stringify(lobby)
  const edited = useRef(new Set()) // 说书人手动改过的名字，不再跟随玩家昵称
  useEffect(() => {
    setNames((v) => Array.from({ length: 15 }, (_, i) => (edited.current.has(i) ? v[i] : lobby[i + 1] || (seated.length ? '' : v[i] || ''))))
  }, [lobbyKey]) // eslint-disable-line react-hooks/exhaustive-deps
  function resize(k) {
    setN(k)
    deal(k)
    onSize(k)
  }

  const [T, O, M, D] = useMemo(() => {
    const c = [...meta.composition[n]]
    if (roles.includes('baron')) { c[0] -= 2; c[1] += 2 }
    return c
  }, [n, roles, meta])
  const count = (t) => roles.filter((r) => r && meta.roles[r].team === t).length
  const counts = [count('townsfolk'), count('outsider'), count('minion'), count('demon')]
  const ok = counts.join() === [T, O, M, D].join()
  const needFt = roles.includes('fortune_teller') || drunkAs === 'fortune_teller'
  const dupes = roles.filter((r, i) => r && roles.indexOf(r) !== i)

  async function start() {
    const nm = Array.from({ length: n }, (_, i) => names[i]?.trim() || `${i + 1}号`)
    try { localStorage.setItem(nameKey(), JSON.stringify(names.slice(0, n))) } catch { /* 忽略 */ }  // 只记住真正填过的名字
    setErr(null)
    const ev = { t: 'setup', roles, names: nm, bluffs }
    if (roles.includes('drunk')) ev.drunk_as = drunkAs || null
    if (needFt) ev.red_herring = +rh || null
    if (!(await send(ev))) setErr('没能开局，原因见页面上方的提示。')
  }

  return (
    <main className="setup">
      <div className="card">
        <div className="row between wrap">
          <div className="st-buddy">
            <Companion role="storyteller" size={66} lines={ST_LINES} say="发好身份，就可以开始第一夜。" />
            <div><h2>开局设置</h2></div>
          </div>
          {seated.length > 0 && <button className="ghost" onClick={invite}><Icon name="link" />邀请玩家</button>}
        </div>
        {seated.length === 0 ? (
          <div className="empty">
            <span>还没有玩家入座。把邀请链接发到群里，玩家打开后自己选座；面对面玩可以直接填名字开局。</span>
            <button className="primary" onClick={invite}><Icon name="link" />邀请玩家</button>
          </div>
        ) : (
          <p className="muted small">已入座 {seated.length} 人：
            {seated.map((x) => (
              <span key={x} className={'chip seated' + (x > n ? ' out' : '')}>{x}号 {lobby[x]}
                <button className="x" title="移出座位" onClick={() => kick(x)} aria-label={`移出 ${x} 号`}><Icon name="x" size={13} /></button>
              </span>
            ))}
          </p>
        )}
        {seated.some((x) => x > n) && <p className="warn">有玩家坐在 {n} 号之后，这局没有他的座位。把人数加上，或请他换到前面的空座。</p>}
        {seated.length > 0 && seated.length < n && <p className="muted small">{n} 人局还有 {n - seated.filter((x) => x <= n).length} 个座位没人坐：现在开局的话，这些座位的玩家要用说书人发的座位链接进来。</p>}
        <div className="row wrap">
          <label>人数
            <select value={n} onChange={(e) => resize(+e.target.value)}>
              {Object.keys(meta.composition).map((k) => <option key={k} value={k}>{k} 人</option>)}
            </select>
          </label>
          <button onClick={() => deal()}><Icon name="dice" />重新随机发牌</button>
          <span className={'comp' + (ok ? ' ok' : ' bad')}>
            镇民 {counts[0]}/{T} · 外来者 {counts[1]}/{O} · 爪牙 {counts[2]}/{M} · 恶魔 {counts[3]}/{D}
          </span>
        </div>
        {dupes.length > 0 && <p className="warn">角色重复：{dupes.map((r) => cn(meta, r)).join('、')}</p>}

        <div className="seat-list">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className={'seat-row ' + (roles[i] ? meta.roles[roles[i]].team : '')}>
              <span className="num">{i + 1}</span>
              <Companion still role={roles[i]} team={roles[i] ? meta.roles[roles[i]].team : ''} veiled={!roles[i]} size={34} className="calm" />
              <input maxLength={16} placeholder={`${i + 1}号玩家名字`} value={names[i] || ''} aria-label={`${i + 1}号名字`}
                onChange={(e) => { const v = [...names]; v[i] = e.target.value; edited.current.add(i); setNames(v) }} />
              <select value={roles[i] || ''} aria-label={`${i + 1}号角色`}
                onChange={(e) => { const v = [...roles]; v[i] = e.target.value; setRoles(v) }}>
                <option value="">选角色</option>
                {Object.entries(meta.teams).map(([t, rs]) => (
                  <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
                ))}
              </select>
            </div>
          ))}
        </div>

        {roles.includes('drunk') && (
          <label className="field">酒鬼以为自己是
            <select value={drunkAs} onChange={(e) => setDrunkAs(e.target.value)}>
              <option value="">选一个不在场的镇民</option>
              {meta.teams.townsfolk.filter((r) => !roles.includes(r)).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
            </select>
          </label>
        )}
        {needFt && (
          <label className="field">红鲱鱼（占卜师查到也显示“有恶魔”的好人）
            <select value={rh} onChange={(e) => setRh(e.target.value)}>
              <option value="">选一名好人</option>
              {roles.map((r, i) => [r, i + 1]).filter(([r]) => r && !isEvil(meta, r)).map(([r, i]) => (
                <option key={i} value={i}>{i}号{names[i - 1] ? ' ' + names[i - 1] : ''}（{cn(meta, r)}）</option>
              ))}
            </select>
          </label>
        )}
        <div className="field">恶魔伪装（3 个不在场的好人角色）
          <div className="row wrap">
            {[0, 1, 2].map((j) => (
              <select key={j} value={bluffs[j] || ''} onChange={(e) => { const v = [...bluffs]; v[j] = e.target.value; setBluffs(v.filter(Boolean)) }}>
                <option value="">—</option>
                {goodNotInPlay([...roles, drunkAs]).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
              </select>
            ))}
          </div>
        </div>
        {err && <p className="warn">{err}</p>}
        <button className="primary big" disabled={busy || !ok || dupes.length > 0 || roles.some((r) => !r)} onClick={start}><Icon name="moon" />发身份，开始第一夜</button>
      </div>
    </main>
  )
}
