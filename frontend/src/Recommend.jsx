import { useState } from 'react'
import { clientId, loadIntent, req, saveIntent } from './api.js'
import InfoInput, { complete } from './InfoInput.jsx'
import { cn, fmtInfo, isDemon, seatName } from './util.js'

const INTENTS = [
  ['balance', '平衡局势'], ['frame', '定向栽赃'], ['protect', '掩护邪恶'], ['help', '辅助善良'],
]

export default function Recommend({ meta, s, p, gid, plan, setPlan, onUse }) {
  const [intent, setIntent] = useState(loadIntent)
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [editing, setEditing] = useState(null) // { infos }

  function updateIntent(next) {
    setIntent(next)
    saveIntent(next)
  }

  async function run(exclude = null) {
    if (intent.kind === 'frame' && !intent.seat) return setErr('请先选择定向栽赃的座位')
    setLoading(true); setErr(null); setEditing(null)
    try {
      const r = await req('/api/recommend', {
        events: s.events,
        intent,
        exclude,
        client_id: clientId(),
        game_id: gid || '',
      })
      setRes(r)
      if (r.error) setErr(r.error)
    } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }

  function applyInfos(rawInfos, edited) {
    const infos = Object.fromEntries(Object.entries(rawInfos).map(([k, v]) => [+k, v]))
    setPlan({ ...plan, ...infos })
    onUse(infos[p.seat], { rec_id: res?.rec_id || '', adopted: true, edited })
  }

  const cand = res?.candidate
  const slots = res?.slots || []

  return (
    <div className="card rec">
      <div className="row between">
        <h3>AI 信息推荐</h3>
        <span className="muted small">{meta.model_label}</span>
      </div>
      <div className="row wrap">
        {INTENTS.map(([k, l]) => (
          <button key={k} className={'chip' + (intent.kind === k ? ' on' : '')} onClick={() => updateIntent({ ...intent, kind: k })}>{l}</button>
        ))}
        {intent.kind === 'frame' && (
          <select value={intent.seat || ''} onChange={(e) => updateIntent({ ...intent, seat: +e.target.value || undefined })} aria-label="选择栽赃目标">
            <option value="">选择栽赃目标…</option>
            {Array.from({ length: s.n }, (_, i) => i + 1).filter((x) => !isDemon(meta, s.roles[x])).map((x) => (
              <option key={x} value={x}>{seatName(s.names, x)}（{cn(meta, s.roles[x])}）</option>
            ))}
          </select>
        )}
      </div>
      <textarea rows={2} placeholder="场上局势备注（可选，跨夜沿用）：例如“6号悍跳共情者，白天大家在怀疑5号”"
        value={intent.text || ''} onChange={(e) => updateIntent({ ...intent, text: e.target.value })} />
      <button className="primary" onClick={() => run(null)} disabled={loading}>
        {loading ? '正在思考最佳方案…' : cand ? '重新生成' : '生成推荐方案'}
      </button>
      {err && <p className="warn">{err}</p>}

      {cand && (
        <div className="cand single">
          <div className="row between">
            <span className={'tag ' + cand.source}>{cand.source === 'model' ? res.model : '本地兜底'} · {res.latency.toFixed(1)}s</span>
            {cand.fixed?.length > 0 && <span className="tag fixed" title="模型原输出不合法，已自动修正为最接近的合法信息">已修正 {cand.fixed.join('、')} 号</span>}
          </div>
          <ul className="slots">
            {slots.map((sl) => (
              <li key={sl.seat} className={sl.seat === p.seat ? 'cur' : ''}>
                <b>{sl.seat}号{cn(meta, sl.role)}</b>：{fmtInfo(meta, sl.role, cand.infos[sl.seat], s.names)}
                {!sl.sober && <span className="tag">假</span>}
              </li>
            ))}
          </ul>
          {cand.reason && <p className="reason">{cand.reason}</p>}
          <div className="row wrap">
            <button className="primary" onClick={() => applyInfos(cand.infos, false)}>采用方案</button>
            <button className="ghost" disabled={loading} onClick={() => run(cand.infos)}>换一套</button>
            <button className="ghost" onClick={() => setEditing({ infos: { ...cand.infos } })}>微调</button>
          </div>
        </div>
      )}

      {editing && (
        <div className="card editor">
          <h4>微调方案</h4>
          {(slots.length ? slots : [{ seat: p.seat, role: p.role, sober: p.sober }]).map((sl) => (
            <div key={sl.seat} className="slot-edit">
              <b>{seatName(s.names, sl.seat)} · {cn(meta, sl.role)}</b>{sl.sober ? '' : <span className="tag">可造假</span>}
              <InfoInput meta={meta} edition={s.edition || 'tb'} role={sl.role} infoKind={sl.info_kind} seat={sl.seat} n={s.n} names={s.names}
                picks={sl.seat === p.seat ? p.picks : editing.infos[sl.seat]?.players && (sl.role === 'fortune_teller' || sl.role === 'seamstress') ? editing.infos[sl.seat].players : undefined}
                options={sl.seat === p.seat ? p.options : undefined} sober={sl.sober}
                value={editing.infos[sl.seat]} onChange={(v) => setEditing({ infos: { ...editing.infos, [sl.seat]: v } })} />
            </div>
          ))}
          <div className="row">
            <button className="primary" disabled={!complete(p.role, meta, withPicks(editing.infos, p)[p.seat], p.info_kind)}
              onClick={() => { applyInfos(withPicks(editing.infos, p), true); setEditing(null) }}>采用修改</button>
            <button className="ghost" onClick={() => setEditing(null)}>取消</button>
          </div>
        </div>
      )}
    </div>
  )
}

function withPicks(infos, p) {
  const out = { ...infos }
  const v = out[p.seat]
  if (v && (p.role === 'fortune_teller' || p.role === 'seamstress')) out[p.seat] = { ...v, players: p.picks }
  if (v && (p.role === 'ravenkeeper' || p.role === 'dreamer')) out[p.seat] = { ...v, player: p.picks }
  return out
}
