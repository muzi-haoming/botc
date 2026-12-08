import { cn, fmtInfo, seatName, TEAM_CN } from './util.js'
import { CloseBtn, Modal } from './ui.jsx'
import Icon from './Icon.jsx'

// 座位详情：真实身份（说书人可见）、收到的历史信息、一键全屏亮屏展示该玩家以为的身份
export default function SeatSheet({ meta, s, seat, onShowRole, close }) {
  const role = s.roles[seat]
  const dead = !s.alive.includes(seat)
  const myInfos = s.infos.filter((i) => i.seat === seat)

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

      <div className="row">
        <button className="primary" onClick={() => { close(); onShowRole(seat) }}>
          <Icon name="eye" size={16} />亮屏展示他的身份{role === 'drunk' ? '（自动显示假镇民）' : ''}
        </button>
      </div>

      {myInfos.length > 0 && (
        <div className="card inner">
          <h4>他实际收到的信息</h4>
          {myInfos.map((i, k) => <div key={k}>第{i.night}夜：{fmtInfo(meta, i.role, i.info, s.names)}</div>)}
        </div>
      )}
    </Modal>
  )
}
