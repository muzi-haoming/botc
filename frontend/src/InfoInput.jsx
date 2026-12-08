import { cn, fmtInfo, seatName, TEAM_CN } from './util.js'

// 按信息格式输入。picks 已知（夜里占卜师 / 守鸦人已选人）时不能改；信息板里报信息时可以填。
export default function InfoInput({ meta, role, seat, n, names, picks, options, value, onChange, sober }) {
  const def = meta.roles[role]
  const kind = def.info
  const v = value || {}
  const set = (patch) => onChange({ ...v, ...patch })
  const seats = Array.from({ length: n }, (_, i) => i + 1)
  const SeatSel = ({ val, onPick, exclude = [], label }) => ( // 普通函数调用（不是组件），避免每次渲染重新挂载
    <select value={val ?? ''} onChange={(e) => onPick(e.target.value ? +e.target.value : null)} aria-label={label}>
      <option value="">选座位</option>
      {seats.filter((x) => !exclude.includes(x)).map((x) => <option key={x} value={x}>{seatName(names, x)}</option>)}
    </select>
  )

  let editor = null
  if (kind === 'pair') {
    const cat = meta.teams[def.category]
    const pl = v.players || [null, null]
    editor = (
      <div className="row wrap">
        {role === 'librarian' && (
          <label className="chk"><input type="checkbox" checked={!!v.none} onChange={(e) => onChange(e.target.checked ? { none: true } : {})} />没有外来者</label>
        )}
        {!v.none && <>
          {SeatSel({ val: pl[0], exclude: [seat, pl[1]], label: "玩家一", onPick: (x) => set({ players: [x, pl[1]] }) })}
          {SeatSel({ val: pl[1], exclude: [seat, pl[0]], label: "玩家二", onPick: (x) => set({ players: [pl[0], x] }) })}
          <span>之一是</span>
          <select value={v.role || ''} onChange={(e) => set({ role: e.target.value || undefined })} aria-label="角色">
            <option value="">选{TEAM_CN[def.category]}</option>
            {cat.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
          </select>
        </>}
      </div>
    )
  } else if (kind === 'number') {
    const hi = role === 'empath' ? 2 : Math.floor(n / 2)
    editor = (
      <div className="row wrap">
        {Array.from({ length: hi + 1 }, (_, i) => (
          <button key={i} className={'num-btn' + (v.number === i ? ' on' : '')} onClick={() => onChange({ number: i })}>{i}</button>
        ))}
      </div>
    )
  } else if (kind === 'ft') {
    const pl = picks || v.players || [null, null]
    editor = (
      <div className="row wrap">
        {picks ? <span>{seatName(names, pl[0])}、{seatName(names, pl[1])}：</span> : <>
          {SeatSel({ val: pl[0], exclude: [pl[1]], label: "玩家一", onPick: (x) => set({ players: [x, pl[1]] }) })}
          {SeatSel({ val: pl[1], exclude: [pl[0]], label: "玩家二", onPick: (x) => set({ players: [pl[0], x] }) })}
        </>}
        <button className={'num-btn' + (v.yes === true ? ' on' : '')} onClick={() => set({ yes: true, players: pl })}>有恶魔</button>
        <button className={'num-btn' + (v.yes === false ? ' on' : '')} onClick={() => set({ yes: false, players: pl })}>没有</button>
      </div>
    )
  } else if (kind === 'role') {
    editor = (
      <div className="row wrap">
        {role === 'ravenkeeper' && (picks != null
          ? <span>{seatName(names, picks)} 是</span>
          : SeatSel({ val: v.player, label: "守鸦人选的人", onPick: (x) => set({ player: x }) }))}
        <select value={v.role || ''} onChange={(e) => set({ role: e.target.value || undefined, ...(role === 'ravenkeeper' && picks != null ? { player: picks } : {}) })} aria-label="角色">
          <option value="">选角色</option>
          {Object.entries(meta.teams).map(([t, rs]) => (
            <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div className="info-input">
      {options && options.length > 0 && (
        <div className="chips" aria-label="合法信息">
          <span className="muted">{sober ? '真信息：' : '可选：'}</span>
          {options.map((o, i) => {
            const on = same(o, value)
            return <button key={i} className={'chip' + (on ? ' on' : '')} onClick={() => onChange(o)}>{fmtInfo(meta, role, o, names)}</button>
          })}
        </div>
      )}
      {editor}
    </div>
  )
}

// 与键顺序无关的比较
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x))
export const same = (a, b) => !!a && !!b && canon(a) === canon(b)

export function complete(role, meta, v) {
  if (!v) return false
  const kind = meta.roles[role].info
  if (kind === 'pair') return !!v.none || (v.players?.every((x) => x) && !!v.role)
  if (kind === 'number') return Number.isInteger(v.number)
  if (kind === 'ft') return typeof v.yes === 'boolean' && v.players?.every((x) => x)
  if (kind === 'role') return !!v.role && (role !== 'ravenkeeper' || !!v.player)
  return false
}
