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
  const [rh, setRh] = useState('')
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
    const good = rs.map((r, i) => [r, i + 1]).filter(([r]) => !isEvil(meta, r)).map(([, i]) => i)
    setRh(good[Math.floor(Math.random() * good.length)] || '')
    const realDemon = rs.find((r) => isDemon(meta, r)) || t.demon?.[0] || ''
    setLunaticAs(targetEd === 'bmr' && rs.includes('lunatic') ? realDemon : '')
    setTwinGood(targetEd === 'snv' && rs.includes('evil_twin') ? (good[Math.floor(Math.random() * good.length)] || '') : '')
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

  // 手动修改角色列表新增疯子/镜像双子/酒鬼时，自动补齐有效默认值，避免下拉框显示与实际状态不一致
  useEffect(() => {
    if (needLunatic && !lunaticAs) {
      const realDemon = roles.find((r) => isDemon(meta, r)) || edTeams.demon?.[0] || ''
      if (realDemon) setLunaticAs(realDemon)
    }
    if (needTwin && !twinGood) {
      const firstGood = roles.findIndex((r) => r && !isEvil(meta, r))
      if (firstGood >= 0) setTwinGood(String(firstGood + 1))
    }
  }, [needLunatic, lunaticAs, needTwin, twinGood, roles, meta, edTeams])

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
            <p className="muted small">三大基础官方剧本均已完整支持；开局后点顶部「逐个发身份」即可全屏亮屏发牌。</p>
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
          <button onClick={() => deal(n, ed)}><Icon name="dice" />重新随机发牌</button>
          <span className={'comp' + (ok ? ' ok' : ' bad')}>{compHint}</span>
        </div>
        {dupes.length > 0 && <p className="warn">角色重复：{dupes.map((r) => cn(meta, r)).join('、')}</p>}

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

        {ed === 'tb' && roles.includes('drunk') && (
          <label className="field">酒鬼以为自己是
            <select value={drunkAs} onChange={(e) => setDrunkAs(e.target.value)}>
              <option value="">选一个不在场的镇民</option>
              {(edTeams.townsfolk || []).filter((r) => !roles.includes(r)).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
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
        {needLunatic && (
          <label className="field">疯子以为自己是哪位恶魔（亮屏发牌将自动显示该假恶魔）
            <select value={lunaticAs} onChange={(e) => setLunaticAs(e.target.value)}>
              {(edTeams.demon || []).map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
            </select>
          </label>
        )}
        {needTwin && (
          <label className="field">镜像双子的善良双子（首夜互相确认，被处决则邪恶获胜）
            <select value={twinGood} onChange={(e) => setTwinGood(e.target.value)}>
              <option value="">选一名善良玩家</option>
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
        <button className="primary big" disabled={busy || !ok || dupes.length > 0 || roles.some((r) => !r)} onClick={start}>
          <Icon name="moon" />发身份，开始《{edData.cn}》第一夜
        </button>
      </div>
    </main>
  )
}
