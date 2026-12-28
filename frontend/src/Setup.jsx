import { useEffect, useMemo, useState } from 'react'
import { allowedComps, cn, getEd, isDemon, isEvil, randomDeal, TEAM_CN, teamOf } from './util.js'
import Icon from './Icon.jsx'
import Companion from './Companion.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'

const FALLBACK_EDITIONS = [
  { id: 'tb', cn: '暗流涌动', en: 'Trouble Brewing', desc: '经典入门剧本，逻辑与醉毒博弈' },
  { id: 'bmr', cn: '黯月初升', en: 'Bad Moon Rising', desc: '高烈度死亡、保护与复活博弈' },
  { id: 'snv', cn: '梦殒春宵', en: 'Sects & Violets', desc: '疯狂、变形与信息反转的推理盛宴' },
]

const NAME_KEY = 'botc_local_names'
const SIZE_KEY = 'botc_local_size'
const ED_KEY = 'botc_local_edition'

export default function Setup({ meta, send, busy }) {
  const editionCards = useMemo(() => {
    const order = meta.edition_order || ['tb', 'bmr', 'snv']
    return order.map((id) => {
      const m = meta.editions?.[id]
      const fb = FALLBACK_EDITIONS.find((x) => x.id === id) || FALLBACK_EDITIONS[0]
      return {
        id,
        cn: m?.cn || fb.cn,
        en: m?.en || fb.en,
        desc: m?.desc || fb.desc,
      }
    })
  }, [meta])

  const [ed, setEd] = useState(() => {
    try {
      const saved = localStorage.getItem(ED_KEY)
      return saved && (meta.editions?.[saved] || saved === 'tb') ? saved : 'tb'
    } catch { return 'tb' }
  })
  const [n, setN] = useState(() => {
    try { const k = +localStorage.getItem(SIZE_KEY); return k >= 5 && k <= 15 ? k : 7 } catch { return 7 }
  })
  const [names, setNames] = useState(() => {
    try { return (JSON.parse(localStorage.getItem(NAME_KEY)) || []).map((x, i) => (x === `${i + 1}号` ? '' : x)) } catch { return [] }
  })
  const [roles, setRoles] = useState(() => randomDeal(meta, 7, 'tb'))
  const [drunkAs, setDrunkAs] = useState('')
  const [rh, setRh] = useState('') // 取消默认随机干扰项，改为开局显眼必选以强化说书人流程记忆
  const [lunaticAs, setLunaticAs] = useState('')
  const [twinGood, setTwinGood] = useState('')
  const [bluffs, setBluffs] = useState([])
  const [err, setErr] = useState(null)

  const edData = getEd(meta, ed)
  const edTeams = edData.teams

  const goodNotInPlay = (rs, curEd = ed) => {
    const t = getEd(meta, curEd).teams
    return [...(t.townsfolk || []), ...(t.outsider || [])].filter((r) => !rs.includes(r) && r !== 'drunk')
  }

  function deal(k = n, targetEd = ed) {
    const t = getEd(meta, targetEd).teams
    const rs = randomDeal(meta, k, targetEd)
    setRoles(rs)
    const tfFree = (t.townsfolk || []).filter((r) => !rs.includes(r))
    const da = targetEd === 'tb' && rs.includes('drunk') ? (tfFree[Math.floor(Math.random() * tfFree.length)] || '') : ''
    setDrunkAs(da)
    // 占卜师干扰项默认留空，提示说书人亲手选择（或点击旁边“随机选一个”）
    setRh('')
    const good = rs.map((r, i) => [r, i + 1]).filter(([r]) => !isEvil(meta, r)).map(([, i]) => i)
    const realDemon = rs.find((r) => isDemon(meta, r)) || t.demon?.[0] || ''
    setLunaticAs(targetEd === 'bmr' && rs.includes('lunatic') ? realDemon : '')
    setTwinGood(targetEd === 'snv' && rs.includes('evil_twin') ? String(good[Math.floor(Math.random() * good.length)] || '') : '')
    setBluffs(goodNotInPlay([...rs, da], targetEd).sort(() => Math.random() - 0.5).slice(0, 3))
  }

  useEffect(() => { deal(n, ed) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function switchEdition(nextEd) {
    if (nextEd === ed) return
    setEd(nextEd)
    setErr(null)
    try { localStorage.setItem(ED_KEY, nextEd) } catch { /* 忽略 */ }
    deal(n, nextEd)
  }

  function resize(k) {
    setN(k)
    try { localStorage.setItem(SIZE_KEY, String(k)) } catch { /* 忽略 */ }
    deal(k, ed)
  }

  const validComps = useMemo(() => allowedComps(meta, n, roles, ed), [meta, n, roles, ed])
  const count = (t) => roles.filter((r) => r && teamOf(meta, r) === t).length
  const counts = [count('townsfolk'), count('outsider'), count('minion'), count('demon')]
  const ok = validComps.some((c) => c.join() === counts.join())
  const compHint = useMemo(() => {
    if (validComps.length === 1) {
      const [T, O, M, D] = validComps[0]
      return `镇民 ${counts[0]}/${T} · 外来者 ${counts[1]}/${O} · 爪牙 ${counts[2]}/${M} · 恶魔 ${counts[3]}/${D}`
    }
    const ts = [...new Set(validComps.map((c) => c[0]))].join('/')
    const os = [...new Set(validComps.map((c) => c[1]))].join('/')
    const [, , M, D] = validComps[0]
    return `镇民 ${counts[0]}(${ts}) · 外来者 ${counts[1]}(${os}) · 爪牙 ${counts[2]}/${M} · 恶魔 ${counts[3]}/${D}`
  }, [validComps, counts])

  const needFt = ed === 'tb' && (roles.includes('fortune_teller') || drunkAs === 'fortune_teller')
  const needLunatic = ed === 'bmr' && roles.includes('lunatic')
  const needTwin = ed === 'snv' && roles.includes('evil_twin')
  const dupes = roles.filter((r, i) => r && roles.indexOf(r) !== i)

  const goodSeats = roles.map((r, i) => [r, i + 1]).filter(([r]) => r && !isEvil(meta, r))
  const availBluffs = goodNotInPlay([...roles, drunkAs])
  const roleSeatMap = useMemo(() => {
    const m = {}
    roles.forEach((r, idx) => { if (r) m[r] = idx + 1 })
    return m
  }, [roles])

  // 手动改角色时自动清理无效伪装、补齐疯子/双子默认值（干扰项保持显式必选）
  useEffect(() => {
    if (needLunatic && !lunaticAs) {
      const realDemon = roles.find((r) => isDemon(meta, r)) || edTeams.demon?.[0] || ''
      if (realDemon) setLunaticAs(realDemon)
    }
    if (needTwin && !twinGood) {
      const firstGood = roles.findIndex((r) => r && !isEvil(meta, r))
      if (firstGood >= 0) setTwinGood(String(firstGood + 1))
    }
    setBluffs((prev) => prev.filter((b) => availBluffs.includes(b)))
  }, [needLunatic, lunaticAs, needTwin, twinGood, roles, drunkAs, meta, edTeams]) // eslint-disable-line react-hooks/exhaustive-deps

  function toggleBluff(r) {
    setBluffs((prev) => {
      if (prev.includes(r)) return prev.filter((x) => x !== r)
      if (prev.length >= 3) return [...prev.slice(1), r]
      return [...prev, r]
    })
  }

  function randomRh() {
    if (!goodSeats.length) return
    const pick = goodSeats[Math.floor(Math.random() * goodSeats.length)][1]
    setRh(String(pick))
  }

  const missingRh = needFt && !rh
  const missingDrunkAs = ed === 'tb' && roles.includes('drunk') && !drunkAs

  async function start() {
    const nm = Array.from({ length: n }, (_, i) => names[i]?.trim() || `${i + 1}号`)
    try { localStorage.setItem(NAME_KEY, JSON.stringify(names.slice(0, n))) } catch { /* 忽略 */ }
    setErr(null)
    const ev = { t: 'setup', edition: ed, roles, names: nm, bluffs }
    if (ed === 'tb' && roles.includes('drunk')) ev.drunk_as = drunkAs || null
    if (needFt) ev.red_herring = +rh || null
    if (needLunatic && lunaticAs) ev.lunatic_as = lunaticAs
    if (needTwin && twinGood) ev.evil_twin_good = +twinGood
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
            <p className="muted small">三大基础官方剧本均已完整支持；开局后支持「玩家线下盲抽」或「逐个亮屏发牌」。</p>
          </div>
        </div>
        <OrnamentDivider />

        <div className="edition-grid" role="radiogroup" aria-label="选择官方剧本">
          {editionCards.map((item) => {
            const active = ed === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={'edition-card' + (active ? ' active' : '')}
                aria-checked={active}
                role="radio"
                onClick={() => switchEdition(item.id)}
              >
                <div className="row between">
                  <span className="edition-cn">{item.cn}</span>
                  <span className={'tag ' + (active ? 'ready' : '')}>{active ? '已选剧本' : '点击切换'}</span>
                </div>
                <div className="edition-en">{item.en}</div>
                <div className="edition-desc">{item.desc}</div>
              </button>
            )
          })}
        </div>

        <hr />
        <div className="row wrap">
          <label>人数
            <select value={n} onChange={(e) => resize(+e.target.value)}>
              {Object.keys(meta.composition).map((k) => <option key={k} value={k}>{k} 人</option>)}
            </select>
          </label>
          <button type="button" onClick={() => deal(n, ed)}><Icon name="dice" />重新随机发牌</button>
          <span className={'comp' + (ok ? ' ok' : ' bad')}>{compHint}</span>
        </div>
        {dupes.length > 0 && <p className="warn">角色重复：{dupes.map((r) => cn(meta, r)).join('、')}</p>}

        {/* 置顶显眼关键配置卡（不再藏在长座位列表最底部！） */}
        <div className="setup-key-box">
          {ed === 'tb' && roles.includes('drunk') && (
            <label className={'field' + (missingDrunkAs ? ' field-need' : '')}>
              <span>酒鬼以为自己是（必选不在场镇民）</span>
              <select value={drunkAs} onChange={(e) => setDrunkAs(e.target.value)}>
                <option value="">请选择一个不在场的镇民</option>
                {(edTeams.townsfolk || []).filter((r) => !roles.includes(r)).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
              </select>
            </label>
          )}
          {needFt && (
            <div className={'field' + (missingRh ? ' field-need' : '')}>
              <div className="row between wrap" style={{ margin: 0 }}>
                <span><b>占卜师干扰项（红鲱鱼）</b> · 必选一名善良玩家</span>
                <button type="button" className="ghost small" onClick={randomRh}>随机选一个</button>
              </div>
              <select value={rh} onChange={(e) => setRh(e.target.value)}>
                <option value="">请亲手指定干扰项（查到将显示“有恶魔”）…</option>
                {goodSeats.map(([r, i]) => (
                  <option key={i} value={i}>{i}号{names[i - 1] ? ' ' + names[i - 1] : ''}（{cn(meta, r)}）</option>
                ))}
              </select>
            </div>
          )}
          {needLunatic && (
            <label className="field">
              <span>疯子以为自己是哪位恶魔（亮屏发牌将自动显示该假恶魔）</span>
              <select value={lunaticAs} onChange={(e) => setLunaticAs(e.target.value)}>
                {(edTeams.demon || []).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
              </select>
            </label>
          )}
          {needTwin && (
            <label className="field">
              <span>镜像双子的善良双子（首夜互相确认，被处决则邪恶获胜）</span>
              <select value={twinGood} onChange={(e) => setTwinGood(e.target.value)}>
                <option value="">选一名善良玩家</option>
                {goodSeats.map(([r, i]) => (
                  <option key={i} value={i}>{i}号{names[i - 1] ? ' ' + names[i - 1] : ''}（{cn(meta, r)}）</option>
                ))}
              </select>
            </label>
          )}

          {/* 恶魔伪装：直接列出所有不在场好人，一键点选最多 3 个，一眼看全！ */}
          <div className="field" style={{ marginBottom: 0 }}>
            <div className="row between wrap" style={{ margin: 0 }}>
              <span><b>恶魔伪装</b>（已选 {bluffs.length}/3 · 仅展示不在场好人，点选即换）</span>
              <button type="button" className="ghost small" onClick={() => setBluffs([...availBluffs].sort(() => Math.random() - 0.5).slice(0, 3))}>随机 3 个</button>
            </div>
            <div className="bluff-chips">
              {availBluffs.map((r) => {
                const picked = bluffs.includes(r)
                return (
                  <button key={r} type="button" className={'chip' + (picked ? ' on' : '')} onClick={() => toggleBluff(r)}>
                    {cn(meta, r)}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 在场 / 不在场全板角色一眼总览 */}
        <details className="roster-board" open>
          <summary>全板角色总览（亮色带座号 = 已在场 · 暗色 = 不在场）</summary>
          <div className="roster-rows">
            {Object.entries(edTeams).map(([t, rs]) => (
              <div key={t} className="roster-group">
                <span className={'roster-team ' + t}>{TEAM_CN[t]}</span>
                <div className="roster-pills">
                  {rs.map((r) => {
                    const seat = roleSeatMap[r]
                    const isBluff = bluffs.includes(r)
                    const isDrunkFake = ed === 'tb' && drunkAs === r
                    return (
                      <span key={r} className={'rpill ' + t + (seat ? ' in' : ' out') + (isBluff ? ' bluff' : '')}>
                        {seat ? <b>{seat}号</b> : null}
                        {cn(meta, r)}
                        {isBluff && <em>伪</em>}
                        {isDrunkFake && <em>醉</em>}
                      </span>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </details>

        <div className="seat-list">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className={'seat-row ' + (roles[i] ? teamOf(meta, roles[i]) : '')}>
              <span className="num">{i + 1}</span>
              <Companion still role={roles[i]} team={roles[i] ? teamOf(meta, roles[i]) : ''} veiled={!roles[i]} size={34} className="calm" />
              <input maxLength={16} placeholder={`${i + 1}号玩家名字`} value={names[i] || ''} aria-label={`${i + 1}号名字`}
                onChange={(e) => { const v = [...names]; v[i] = e.target.value; setNames(v) }} />
              <select value={roles[i] || ''} aria-label={`${i + 1}号角色`}
                onChange={(e) => { const v = [...roles]; v[i] = e.target.value; setRoles(v) }}>
                <option value="">选角色</option>
                {Object.entries(edTeams).map(([t, rs]) => (
                  <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
                ))}
              </select>
            </div>
          ))}
        </div>

        {missingRh && <p className="warn">请先在上方为占卜师指定一名善良玩家作为「干扰项（红鲱鱼）」。</p>}
        {err && <p className="warn">{err}</p>}
        <button className="primary big" disabled={busy || !ok || dupes.length > 0 || roles.some((r) => !r) || missingRh || missingDrunkAs} onClick={start}>
          <Icon name="moon" />发身份，开始《{edData.cn}》第一夜
        </button>
      </div>
    </main>
  )
}
