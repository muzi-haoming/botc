import { useState } from 'react'
import { cn, fmtInfo, isEvil, seatName } from './util.js'

// 好人如实声称：自己以为的角色 + 收到的全部信息
export const honest = (s, x) => [
  { t: 'claim', seat: x, role: s.roles[x] === 'drunk' ? s.drunk_as : s.roles[x] },
  ...s.infos.filter((i) => i.seat === x).map((i) => ({ t: 'report', seat: x, night: i.night, info: i.info })),
]

// 公开信息板：每个座位声称的角色与报出的信息。求解器只用这里的内容。
export default function Board({ meta, s, sendMany, openSeat }) {
  const [busy, setBusy] = useState(false)
  const reports = (x) => s.reports.filter((r) => r.seat === x && r.role === s.claims[x]).sort((a, b) => a.night - b.night)
  const goodMissing = Array.from({ length: s.n }, (_, i) => i + 1).filter((x) => !isEvil(meta, s.roles[x]) && !s.claims[x])

  async function prefillGood() { // 好人如实预填：只填还没声称的好人，邪恶玩家必须由说书人按实际听到的录入
    setBusy(true)
    await sendMany(goodMissing.flatMap((x) => honest(s, x)))
    setBusy(false)
  }

  return (
    <div className="card board">
      <h3>公开信息板</h3>
      <p className="muted">白天玩家公开说了什么就录什么（点座位或长按圆盘上的座位）。好人视角的概率只根据这里的内容计算。</p>
      {goodMissing.length > 0 && (
        <button className="ghost small" disabled={busy} onClick={prefillGood}>
          好人如实预填（{goodMissing.length} 人：声称自己以为的角色并报出收到的信息）
        </button>
      )}
      <table>
        <tbody>
          {Array.from({ length: s.n }, (_, i) => i + 1).map((x) => (
            <tr key={x} onClick={() => openSeat(x)} className={s.alive.includes(x) ? '' : 'dead'}>
              <td className="who">{seatName(s.names, x)}</td>
              <td>{s.claims[x] ? <b>{cn(meta, s.claims[x])}</b> : <span className="muted">未声称</span>}</td>
              <td>{reports(x).map((r) => <div key={r.night}>第{r.night}夜：{fmtInfo(meta, r.role, r.info, s.names)}</div>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
