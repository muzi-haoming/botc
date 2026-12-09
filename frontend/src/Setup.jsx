import { useEffect, useMemo, useState } from 'react'
import { cn, isEvil, randomDeal, TEAM_CN } from './util.js'
import Icon from './Icon.jsx'
import Companion from './Companion.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'

const EDITIONS = [
  { id: 'tb', cn: '暗流涌动', en: 'Trouble Brewing', desc: '经典入门剧本，5–15 人', ready: true },
  { id: 'bmr', cn: '黯月初升', en: 'Bad Moon Rising', desc: '死亡与复活的博弈', ready: false },
  { id: 'snv', cn: '梦殒春宵', en: 'Sects & Violets', desc: '疯狂与信息反转', ready: false },
]

const NAME_KEY = 'botc_local_names'
const SIZE_KEY = 'botc_local_size'

export default function Setup({ meta, send, busy }) {
  const [n, setN] = useState(() => {
    try { const k = +localStorage.getItem(SIZE_KEY); return k >= 5 && k <= 15 ? k : 7 } catch { return 7 }
  })
  const [names, setNames] = useState(() => {
    try { return (JSON.parse(localStorage.getItem(NAME_KEY)) || []).map((x, i) => (x === `${i + 1}号` ? '' : x)) } catch { return [] }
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

  function resize(k) {
    setN(k)
    try { localStorage.setItem(SIZE_KEY, String(k)) } catch { /* 忽略 */ }
    deal(k)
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
    try { localStorage.setItem(NAME_KEY, JSON.stringify(names.slice(0, n))) } catch { /* 忽略 */ }
    setErr(null)
    const ev = { t: 'setup', roles, names: nm, bluffs }
    if (roles.includes('drunk')) ev.drunk_as = drunkAs || null
    if (needFt) ev.red_herring = +rh || null
    if (!(await send(ev))) setErr('没能开局，原因见页面上方的提示。')
  }

  return (
    <main className="setup">
      <div className="card ornate-box setup-card">
        <CornerFiligree />
        <div className="st-buddy">
          <Companion role="storyteller" size={56} />
          <div>
            <h2>新开一局 · 选择官方剧本</h2>
            <p className="muted small">开局后点顶部「逐个发身份」，即可全屏亮屏依次向玩家发牌。</p>
          </div>
        </div>
        <OrnamentDivider />

        <div className="edition-grid" role="radiogroup" aria-label="选择官方剧本">
          {EDITIONS.map((ed) => (
            <button
              key={ed.id}
              type="button"
              className={'edition-card' + (ed.ready ? ' active' : ' soon')}
              disabled={!ed.ready}
              aria-checked={ed.ready}
              role="radio"
            >
              <div className="row between">
                <span className="edition-cn">{ed.cn}</span>
                <span className={'tag ' + (ed.ready ? 'ready' : 'soon')}>{ed.ready ? '当前版本' : '敬请期待'}</span>
              </div>
              <div className="edition-en">{ed.en}</div>
              <div className="edition-desc">{ed.desc}</div>
            </button>
          ))}
        </div>

        <hr />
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
                onChange={(e) => { const v = [...names]; v[i] = e.target.value; setNames(v) }} />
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
