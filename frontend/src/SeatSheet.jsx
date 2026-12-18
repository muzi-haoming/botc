import { useState } from 'react'
import { cn, fmtInfo, getEd, roleObj, seatName, TEAM_CN } from './util.js'
import { CloseBtn, Modal } from './ui.jsx'
import Icon from './Icon.jsx'

// 座位详情：真实身份、多状态展示、历史信息、全屏亮屏展示、说书人可撤销临场裁决
export default function SeatSheet({ meta, s, seat, onShowRole, send, busy, close }) {
  const [newRole, setNewRole] = useState('')
  const [madRole, setMadRole] = useState(() => s.madness?.[seat] || '')

  const role = s.roles[seat]
  const rObj = roleObj(meta, role) || { team: 'townsfolk', cn: role, ability: '' }
  const edTeams = getEd(meta, s.edition || 'tb').teams
  const dead = !s.alive.includes(seat)
  const myInfos = s.infos.filter((i) => i.seat === seat)
  const align = s.alignments?.[seat] || (['minion', 'demon'].includes(rObj.team) ? 'evil' : 'good')
  const isPoisoned = (s.poisoned_seats || []).includes(seat)
  const isDrunk = (s.drunk_seats || []).includes(seat)
  const isProtected = (s.protected_seats || []).includes(seat)
  const madAs = s.madness?.[seat]

  async function adjust(action, value) {
    if (!send) return
    await send({ t: 'st_adjust', seat, action, ...(value !== undefined ? { value } : {}) })
  }

  return (
    <Modal close={close} label={`${seat}号座位`}>
      <div className="row between">
        <h2>
          {seatName(s.names, seat)}
          {dead && <span className="tag">已死亡</span>}
          {role === 'zombuul' && s.zombuul_half_dead && <span className="tag fixed">假死中</span>}
        </h2>
        <CloseBtn close={close} />
      </div>
      <p>
        <b className={rObj.team}>{cn(meta, role)}</b>（{TEAM_CN[rObj.team]} · 当前阵营：<b>{align === 'evil' ? '邪恶' : '善良'}</b>）
        {role === 'drunk' && <> · 以为自己是 <b>{cn(meta, s.drunk_as)}</b></>}
        {role === 'lunatic' && <> · 以为自己是 <b>{cn(meta, s.lunatic_as)}</b></>}
        {role === 'philosopher' && s.philosopher_as && <> · 已获得 <b>{cn(meta, s.philosopher_as)}</b> 能力</>}
      </p>
      <p className="muted small">{rObj.ability}</p>

      <div className="row wrap">
        {isPoisoned && <span className="tag demon">中毒</span>}
        {isDrunk && <span className="tag outsider">醉酒</span>}
        {isProtected && <span className="tag good">受保护</span>}
        {s.da_protected === seat && <span className="tag minion">魔鬼代言人免死</span>}
        {s.witch_cursed === seat && <span className="tag demon">女巫诅咒</span>}
        {s.grandchild === seat && <span className="tag good">祖母的孙子</span>}
        {s.evil_twin_good === seat && <span className="tag good">善良双子</span>}
        {madAs && <span className="tag fixed">疯狂：{cn(meta, madAs)}</span>}
      </div>

      <div className="row">
        <button className="primary" onClick={() => { close(); onShowRole(seat) }}>
          <Icon name="eye" size={16} />亮屏展示他的身份
          {role === 'drunk' ? '（自动显示假镇民）' : role === 'lunatic' ? '（自动显示假恶魔）' : ''}
        </button>
      </div>

      {myInfos.length > 0 && (
        <div className="card inner">
          <h4>他实际收到的信息</h4>
          {myInfos.map((i, k) => <div key={k}>第{i.night}夜/天：{fmtInfo(meta, i.role, i.info, s.names)}</div>)}
        </div>
      )}

      {send && s.phase !== 'setup' && (
        <details className="st-adjust-box">
          <summary>说书人临场裁决（打破疯狂 / 修补匠暴毙 / 临时改状态，均可撤销）</summary>
          <div className="row wrap" style={{ marginTop: 10 }}>
            {!dead && <button type="button" className="danger small" disabled={busy} onClick={() => adjust('kill')}>立即死亡</button>}
            {!dead && <button type="button" className="danger small" disabled={busy} onClick={() => adjust('execute')}>强制处决</button>}
            {dead && <button type="button" className="ghost small" disabled={busy} onClick={() => adjust('revive')}>复活</button>}
            <button type="button" className="ghost small" disabled={busy} onClick={() => adjust('drunk')}>
              {isDrunk ? '解除手动醉酒' : '标记醉酒'}
            </button>
            <button type="button" className="ghost small" disabled={busy} onClick={() => adjust('poison')}>
              {isPoisoned ? '解除手动中毒' : '标记中毒'}
            </button>
            <button type="button" className="ghost small" disabled={busy} onClick={() => adjust('align', align === 'evil' ? 'good' : 'evil')}>
              转为{align === 'evil' ? '善良' : '邪恶'}阵营
            </button>
          </div>

          <div className="row wrap" style={{ marginTop: 8 }}>
            <select value={madRole} onChange={(e) => setMadRole(e.target.value)} aria-label="疯狂角色">
              <option value="">清除疯狂标记</option>
              {[...(edTeams.townsfolk || []), ...(edTeams.outsider || [])].map((r) => (
                <option key={r} value={r}>疯狂扮演：{cn(meta, r)}</option>
              ))}
            </select>
            <button type="button" className="ghost small" disabled={busy} onClick={() => adjust('mad', madRole)}>更新疯狂</button>
          </div>

          <div className="row wrap" style={{ marginTop: 8 }}>
            <select value={newRole} onChange={(e) => setNewRole(e.target.value)} aria-label="变更为其他角色">
              <option value="">变更为本剧本其他角色…</option>
              {Object.entries(edTeams).map(([t, rs]) => (
                <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
              ))}
            </select>
            <button type="button" className="ghost small" disabled={busy || !newRole}
              onClick={async () => { await adjust('role', newRole); setNewRole('') }}>确认变更</button>
          </div>
        </details>
      )}
    </Modal>
  )
}
