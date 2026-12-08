import { useState } from 'react'
import { api } from './api.js'
import InfoInput, { complete } from './InfoInput.jsx'
import { cn, fmtInfo, pct, seatName } from './util.js'
import Icon from './Icon.jsx'

const INTENTS = [
  ['balance', '平衡'], ['frame', '诬陷'], ['protect', '保护恶魔'], ['help', '给好人甜头'],
]

export default function Recommend({ meta, s, p, plan, setPlan, onUse }) {
  const [intent, setIntent] = useState(s.meta?.intent || { kind: 'balance' })
  const [model, setModel] = useState('dllm')
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [edit, setEdit] = useState(null) // {i, infos, result, errors}

  async function run() {
    if (intent.kind === 'frame' && !intent.seat) return setErr('先选要诬陷的座位')
    setLoading(true); setErr(null); setEdit(null)
    try {
      const r = await api('/api/st/recommend', { intent, model })
      setRes(r)
      if (r.error) setErr(r.error + (r.candidates.length ? '（已用搜索补足）' : ''))
    } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }

  function use(c, i) {
    const infos = Object.fromEntries(Object.entries(c.infos).map(([k, v]) => [+k, v]))
    setPlan({ ...plan, ...infos })
    onUse(infos[p.seat])
    api('/api/st/chosen', { index: i, source: c.source, infos: c.infos }).catch(() => {})
  }

  async function recompute(infos) {
    try {
      const r = await api('/api/st/evaluate', { infos })
      setEdit((e) => ({ ...e, result: r.after, before: r.before, demon: r.demon, errors: r.errors }))
    } catch (e) { setErr(e.message) }
  }

  const slots = res?.slots || []
  return (
    <div className="card rec">
      <div className="row between">
        <h3>信息推荐</h3>
        <select value={model} onChange={(e) => setModel(e.target.value)} aria-label="模型">
          {Object.entries(meta.models).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div className="row wrap">
        {INTENTS.map(([k, l]) => (
          <button key={k} className={'chip' + (intent.kind === k ? ' on' : '')} onClick={() => setIntent({ ...intent, kind: k })}>{l}</button>
        ))}
        {intent.kind === 'frame' && (
          <select value={intent.seat || ''} onChange={(e) => setIntent({ ...intent, seat: +e.target.value || undefined })} aria-label="诬陷谁">
            <option value="">诬陷谁？</option>
            {Array.from({ length: s.n }, (_, i) => i + 1).filter((x) => s.roles[x] !== 'imp').map((x) => (
              <option key={x} value={x}>{seatName(s.names, x)}（{cn(meta, s.roles[x])}）</option>
            ))}
          </select>
        )}
      </div>
      <textarea rows={2} placeholder="补充意图（可选）：例如“配合 6 号悍跳共情者”“和第一夜的误导线接上”"
        value={intent.text || ''} onChange={(e) => setIntent({ ...intent, text: e.target.value })} />
      <button className="primary" onClick={run} disabled={loading}>{loading ? '正在生成三套方案…' : res ? '重新生成' : '生成推荐'}</button>
      {err && <p className="warn">{err}</p>}

      {res && <>
        <p className="muted rec-meta">
          {res.model} · {res.latency.toFixed(1)}s · 真恶魔 {seatName(s.names, res.demon)} 当前在好人眼中 {pct(res.before?.p_demon?.[res.demon])}
          {res.before && !res.before.exact && ' ≈'}
        </p>
        <div className="cards">
          {res.candidates.map((c, i) => (
            <Cand key={i} meta={meta} s={s} slots={slots} c={c} before={res.before} demon={res.demon} cur={p.seat}
              focus={intent.kind === 'frame' ? intent.seat : null}
              onUse={() => use(c, i)} onEdit={() => setEdit({ i, infos: { ...c.infos }, result: c.result, errors: {} })} />
          ))}
          <button className="cand manual" onClick={() => setEdit({ i: -1, infos: {}, result: null, errors: {} })}><Icon name="plus" />自己写一套</button>
        </div>
      </>}
      {!res && <button className="ghost small" onClick={() => setEdit({ i: -1, infos: {}, result: null, errors: {} })}>不用推荐，自己写一套</button>}

      {edit && (
        <div className="card editor">
          <h4>{edit.i < 0 ? '手动方案' : `修改方案 ${edit.i + 1}`}</h4>
          {(slots.length ? slots : [{ seat: p.seat, role: p.role, sober: p.sober }]).map((sl) => (
            <div key={sl.seat} className="slot-edit">
              <b>{seatName(s.names, sl.seat)} · {cn(meta, sl.role)}</b>{sl.sober ? '' : <span className="tag">可造假</span>}
              <InfoInput meta={meta} role={sl.role} seat={sl.seat} n={s.n} names={s.names}
                picks={sl.seat === p.seat ? p.picks : edit.infos[sl.seat]?.players && sl.role === 'fortune_teller' ? edit.infos[sl.seat].players : undefined}
                options={sl.seat === p.seat ? p.options : undefined} sober={sl.sober}
                value={edit.infos[sl.seat]} onChange={(v) => setEdit({ ...edit, infos: { ...edit.infos, [sl.seat]: v } })} />
              {edit.errors?.[sl.seat] && <p className="warn">{edit.errors[sl.seat]}</p>}
            </div>
          ))}
          <div className="row">
            <button onClick={() => recompute(withPicks(edit.infos, p))}>重新计算</button>
            <button className="primary" disabled={!complete(p.role, meta, withPicks(edit.infos, p)[p.seat])}
              onClick={() => { use({ infos: withPicks(edit.infos, p), source: 'manual' }, edit.i); setEdit(null) }}>采用</button>
            <button className="ghost" onClick={() => setEdit(null)}>取消</button>
          </div>
          {edit.result && <Delta s={s} before={edit.before ?? res?.before} after={edit.result} demon={edit.demon ?? res?.demon} focus={intent.kind === 'frame' ? intent.seat : null} />}
        </div>
      )}
    </div>
  )
}

// 当前信息位若是占卜师 / 守鸦人，补上已选的人，后端才能校验
function withPicks(infos, p) {
  const out = { ...infos }
  const v = out[p.seat]
  if (v && p.role === 'fortune_teller') out[p.seat] = { ...v, players: p.picks }
  if (v && p.role === 'ravenkeeper') out[p.seat] = { ...v, player: p.picks }
  return out
}

function Cand({ meta, s, slots, c, before, demon, focus, cur, onUse, onEdit }) {
  return (
    <div className="cand">
      <div className="row between">
        <span className={'tag ' + c.source}>{{ model: '模型', search: '搜索', manual: '手动' }[c.source]}</span>
        {c.fixed?.length > 0 && <span className="tag fixed" title="模型给出的信息不合法，已换成最接近的合法信息">已修正 {c.fixed.join('、')} 号</span>}
      </div>
      <ul className="slots">
        {slots.map((sl) => (
          <li key={sl.seat} className={sl.seat === cur ? 'cur' : ''}>
            <b>{sl.seat}号{cn(meta, sl.role)}</b>：{fmtInfo(meta, sl.role, c.infos[sl.seat], s.names)}
            {!sl.sober && <span className="tag">假</span>}
          </li>
        ))}
      </ul>
      {c.reason && <p className="reason">{c.reason}</p>}
      <Delta s={s} before={before} after={c.result} demon={demon} focus={focus} />
      <div className="row">
        <button className="primary" onClick={onUse}>采用</button>
        <button className="ghost" onClick={onEdit}>修改</button>
      </div>
    </div>
  )
}

// 好人视角概率变化：真恶魔 + 变化最大的座位
export function Delta({ s, before, after, demon, focus }) {
  if (!after) return null
  if (!after.consistent) return <p className="warn">好人视角出现矛盾（没有自洽的世界）：好人会知道有人在撒谎或中毒</p>
  if (!before?.consistent) return null
  const ch = Object.keys(after.p_demon).map((x) => ({ x: +x, a: before.p_demon[x], b: after.p_demon[x] }))
    .filter((d) => d.x !== demon && d.x !== focus && s.alive.includes(d.x)).sort((u, v) => Math.abs(v.b - v.a) - Math.abs(u.b - u.a)).slice(0, 2)
  const arrow = (a, b) => <span className={b > a + 0.005 ? 'up' : b < a - 0.005 ? 'down' : ''}>{pct(a)}→{pct(b)}</span>
  return (
    <div className="delta">
      <div>真恶魔 {demon}号 {arrow(before.p_demon[demon], after.p_demon[demon])}</div>
      {focus && focus !== demon && <div>诬陷目标 {focus}号 {arrow(before.p_demon[focus], after.p_demon[focus])}（邪恶 {pct(before.p_evil[focus])}→{pct(after.p_evil[focus])}）</div>}
      {ch.map((d) => <div key={d.x}>{d.x}号 {arrow(d.a, d.b)}</div>)}
      <div className="muted">自洽世界 {after.worlds}{after.exact ? '' : ' ≈'}</div>
    </div>
  )
}
