import { useState } from 'react'
import InfoInput, { complete } from './InfoInput.jsx'
import { honest } from './Board.jsx'
import { cn, fmtInfo, isEvil, seatName, TEAM_CN } from './util.js'
import { CloseBtn, Modal } from './ui.jsx'

// 座位详情：真实身份（说书人可见）、收到的真实信息、公开声称与报出的信息（可编辑，支持改口）
export default function SeatSheet({ meta, s, seat, send, sendMany, close }) {
  const role = s.roles[seat]
  const acting = role === 'drunk' ? s.drunk_as : role
  const claim = s.claims[seat]
  const [night, setNight] = useState(Math.max(1, s.day))
  const existing = s.reports.find((r) => r.seat === seat && r.night === night && r.role === claim)
  const [draft, setDraft] = useState(null)
  const value = draft ?? existing?.info ?? null
  const hasInfo = claim && meta.roles[claim].info
  const dead = !s.alive.includes(seat)

  return (
    <Modal close={close} label={`${seat}号座位`}>
        <div className="row between">
          <h2>{seatName(s.names, seat)}{dead && <span className="tag">已死亡</span>}</h2>
          <CloseBtn close={close} />
        </div>
        <p>
          <b className={meta.roles[role].team}>{cn(meta, role)}</b>（{TEAM_CN[meta.roles[role].team]}）
          {role === 'drunk' && <> · 以为自己是 <b>{cn(meta, s.drunk_as)}</b></>}
        </p>
        <p className="muted small">{meta.roles[role].ability}</p>
        {s.infos.filter((i) => i.seat === seat).length > 0 && (
          <div className="card inner">
            <h4>他实际收到的信息</h4>
            {s.infos.filter((i) => i.seat === seat).map((i, k) => <div key={k}>第{i.night}夜：{fmtInfo(meta, i.role, i.info, s.names)}</div>)}
          </div>
        )}

        <h3>公开声称</h3>
        <div className="row wrap">
          <select value={claim || ''} onChange={(e) => send({ t: 'claim', seat, role: e.target.value || null })} aria-label="声称角色">
            <option value="">未声称</option>
            {Object.entries(meta.teams).map(([t, rs]) => (
              <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
            ))}
          </select>
          {!isEvil(meta, role) && claim !== acting && (
            <button className="ghost small" onClick={() => sendMany(honest(s, seat))}>如实预填</button>
          )}
        </div>
        {claim && claim !== acting && !isEvil(meta, role) && <p className="hint">好人声称的角色和他以为的不同（求解器假设好人如实声称）</p>}

        {hasInfo && (
          <>
            <h3>报出的信息</h3>
            <div className="row wrap">
              {Array.from({ length: s.day }, (_, i) => i + 1).map((k) => (
                <button key={k} className={'chip' + (k === night ? ' on' : '')} onClick={() => { setNight(k); setDraft(null) }}>
                  第{k}夜{s.reports.some((r) => r.seat === seat && r.night === k && r.role === claim) ? '（已录）' : ''}
                </button>
              ))}
            </div>
            <InfoInput meta={meta} role={claim} seat={seat} n={s.n} names={s.names} value={value} onChange={setDraft} />
            <div className="row">
              <button className="primary" disabled={!complete(claim, meta, value)}
                onClick={async () => { if (await send({ t: 'report', seat, night, info: value })) setDraft(null) }}>保存第{night}夜信息</button>
              {existing && <button className="ghost" onClick={() => send({ t: 'report', seat, night, info: null })}>删除</button>}
            </div>
          </>
        )}
    </Modal>
  )
}
