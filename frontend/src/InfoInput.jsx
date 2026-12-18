import { cn, fmtInfo, getEd, roleObj, seatName, TEAM_CN } from './util.js'

// 按信息格式输入（支持全部 10 种官方剧本信息格式）。
export default function InfoInput({ meta, edition = 'tb', role, infoKind, seat, n, names, picks, options, value, onChange, sober }) {
  const def = roleObj(meta, role) || {}
  const kind = infoKind || def.info
  const edTeams = getEd(meta, edition).teams
  const v = value || {}
  const set = (patch) => onChange({ ...v, ...patch })
  const seats = Array.from({ length: n }, (_, i) => i + 1)

  const SeatSel = ({ val, onPick, exclude = [], label }) => (
    <select value={val ?? ''} onChange={(e) => onPick(e.target.value ? +e.target.value : null)} aria-label={label}>
      <option value="">选座位</option>
      {seats.filter((x) => !exclude.includes(x)).map((x) => <option key={x} value={x}>{seatName(names, x)}</option>)}
    </select>
  )

  let editor = null
  if (kind === 'pair') {
    const cat = edTeams[def.category] || []
    const pl = v.players || [null, null]
    editor = (
      <div className="row wrap">
        {role === 'librarian' && (
          <label className="chk"><input type="checkbox" checked={!!v.none} onChange={(e) => onChange(e.target.checked ? { none: true } : {})} />没有外来者</label>
        )}
        {!v.none && <>
          {SeatSel({ val: pl[0], exclude: [seat, pl[1]], label: '玩家一', onPick: (x) => set({ players: [x, pl[1]] }) })}
          {SeatSel({ val: pl[1], exclude: [seat, pl[0]], label: '玩家二', onPick: (x) => set({ players: [pl[0], x] }) })}
          <span>之一是</span>
          <select value={v.role || ''} onChange={(e) => set({ role: e.target.value || undefined })} aria-label="角色">
            <option value="">选{TEAM_CN[def.category]}</option>
            {cat.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
          </select>
        </>}
      </div>
    )
  } else if (kind === 'number') {
    const hi = (role === 'empath' || role === 'chambermaid') ? 2
      : (role === 'chef' || role === 'clockmaker') ? Math.floor(n / 2)
      : role === 'juggler' ? 5
      : n
    editor = (
      <div className="row wrap">
        {Array.from({ length: hi + 1 }, (_, i) => (
          <button key={i} type="button" className={'num-btn' + (v.number === i ? ' on' : '')} onClick={() => onChange({ number: i })}>{i}</button>
        ))}
      </div>
    )
  } else if (kind === 'ft') {
    const pl = picks || v.players || [null, null]
    editor = (
      <div className="row wrap">
        {picks ? <span>{seatName(names, pl[0])}、{seatName(names, pl[1])}：</span> : <>
          {SeatSel({ val: pl[0], exclude: [pl[1]], label: '玩家一', onPick: (x) => set({ players: [x, pl[1]] }) })}
          {SeatSel({ val: pl[1], exclude: [pl[0]], label: '玩家二', onPick: (x) => set({ players: [pl[0], x] }) })}
        </>}
        <button type="button" className={'num-btn' + (v.yes === true ? ' on' : '')} onClick={() => set({ yes: true, players: pl })}>有恶魔</button>
        <button type="button" className={'num-btn' + (v.yes === false ? ' on' : '')} onClick={() => set({ yes: false, players: pl })}>没有</button>
      </div>
    )
  } else if (kind === 'role') {
    editor = (
      <div className="row wrap">
        {role === 'ravenkeeper' && (picks != null
          ? <span>{seatName(names, picks)} 是</span>
          : SeatSel({ val: v.player, label: '守鸦人选的人', onPick: (x) => set({ player: x }) }))}
        <select value={v.role || ''} onChange={(e) => set({ role: e.target.value || undefined, ...(role === 'ravenkeeper' && picks != null ? { player: picks } : {}) })} aria-label="角色">
          <option value="">选角色</option>
          {Object.entries(edTeams).map(([t, rs]) => (
            <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
          ))}
        </select>
      </div>
    )
  } else if (kind === 'granny') {
    const goodGroups = [['townsfolk', edTeams.townsfolk || []], ['outsider', edTeams.outsider || []]]
    editor = (
      <div className="row wrap">
        <span>孙子：</span>
        {SeatSel({ val: v.player, exclude: [seat], label: '孙子座位', onPick: (x) => set({ player: x }) })}
        <span>是</span>
        <select value={v.role || ''} onChange={(e) => set({ role: e.target.value || undefined })} aria-label="孙子角色">
          <option value="">选善良角色</option>
          {goodGroups.map(([t, rs]) => (
            <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
          ))}
        </select>
      </div>
    )
  } else if (kind === 'roles_list') {
    const outs = edTeams.outsider || []
    const picked = Array.isArray(v.roles) ? v.roles : []
    const toggle = (r) => {
      const next = picked.includes(r) ? picked.filter((x) => x !== r) : [...picked, r]
      onChange({ roles: next })
    }
    editor = (
      <div className="row wrap">
        <button type="button" className={'chip' + (Array.isArray(v.roles) && picked.length === 0 ? ' on' : '')} onClick={() => onChange({ roles: [] })}>无外来者</button>
        {outs.map((r) => (
          <button key={r} type="button" className={'chip' + (picked.includes(r) ? ' on' : '')} onClick={() => toggle(r)}>{cn(meta, r)}</button>
        ))}
      </div>
    )
  } else if (kind === 'dream') {
    const target = picks != null ? picks : v.player
    const cur = Array.isArray(v.roles) ? v.roles : ['', '']
    const goodRs = [...(edTeams.townsfolk || []), ...(edTeams.outsider || [])]
    const evilRs = [...(edTeams.minion || []), ...(edTeams.demon || [])]
    editor = (
      <div className="row wrap">
        {picks != null ? <span>{seatName(names, target)} 可能是：</span> : SeatSel({ val: target, exclude: [seat], label: '筑梦目标', onPick: (x) => set({ player: x }) })}
        <select value={cur[0] || ''} onChange={(e) => set({ player: target, roles: [e.target.value, cur[1]] })} aria-label="善良角色">
          <option value="">选 1 个善良角色</option>
          {goodRs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
        </select>
        <span>或</span>
        <select value={cur[1] || ''} onChange={(e) => set({ player: target, roles: [cur[0], e.target.value] })} aria-label="邪恶角色">
          <option value="">选 1 个邪恶角色</option>
          {evilRs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}
        </select>
      </div>
    )
  } else if (kind === 'yesno') {
    const pl = role === 'seamstress' ? (picks || v.players || [null, null]) : null
    const yesLabel = role === 'seamstress' ? '同一阵营' : role === 'flowergirl' ? '恶魔投了票' : role === 'town_crier' ? '爪牙提名过' : '是'
    const noLabel = role === 'seamstress' ? '不同阵营' : role === 'flowergirl' ? '恶魔没投票' : role === 'town_crier' ? '爪牙没提名' : '否'
    editor = (
      <div className="row wrap">
        {pl && <span>{seatName(names, pl[0])} 与 {seatName(names, pl[1])}：</span>}
        <button type="button" className={'num-btn' + (v.yes === true ? ' on' : '')}
          onClick={() => onChange(pl ? { players: pl, yes: true } : { yes: true })}>{yesLabel}</button>
        <button type="button" className={'num-btn' + (v.yes === false ? ' on' : '')}
          onClick={() => onChange(pl ? { players: pl, yes: false } : { yes: false })}>{noLabel}</button>
      </div>
    )
  } else if (kind === 'pair_demon') {
    const pl = v.players || [null, null]
    editor = (
      <div className="row wrap">
        {SeatSel({ val: pl[0], exclude: [seat, pl[1]], label: '玩家一', onPick: (x) => set({ players: [x, pl[1]] }) })}
        {SeatSel({ val: pl[1], exclude: [seat, pl[0]], label: '玩家二', onPick: (x) => set({ players: [pl[0], x] }) })}
        <span>之中有一位是恶魔</span>
      </div>
    )
  } else if (kind === 'text') {
    editor = (
      <textarea rows={3} placeholder="输入要给该玩家的文本信息" value={v.text || ''}
        onChange={(e) => onChange({ text: e.target.value })} />
    )
  }

  return (
    <div className="info-input">
      {options && options.length > 0 && (
        <div className="chips" aria-label="合法信息">
          <span className="muted">{sober ? '可选合法信息：' : '可选：'}</span>
          {options.map((o, i) => {
            const on = same(o, value)
            return <button key={i} type="button" className={'chip' + (on ? ' on' : '')} onClick={() => onChange(o)}>{fmtInfo(meta, role, o, names)}</button>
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

export function complete(role, meta, v, infoKind) {
  if (!v) return false
  const kind = infoKind || roleObj(meta, role)?.info
  if (kind === 'pair') return !!v.none || (v.players?.every((x) => x) && !!v.role)
  if (kind === 'number') return Number.isInteger(v.number)
  if (kind === 'ft') return typeof v.yes === 'boolean' && v.players?.every((x) => x)
  if (kind === 'role') return !!v.role && (role !== 'ravenkeeper' || !!v.player)
  if (kind === 'granny') return !!v.player && !!v.role
  if (kind === 'roles_list') return Array.isArray(v.roles)
  if (kind === 'dream') return !!v.player && Array.isArray(v.roles) && v.roles.length === 2 && !!v.roles[0] && !!v.roles[1]
  if (kind === 'yesno') return typeof v.yes === 'boolean' && (role !== 'seamstress' || v.players?.every((x) => x))
  if (kind === 'pair_demon') return v.players?.length === 2 && v.players.every((x) => x)
  if (kind === 'text') return typeof v.text === 'string' && v.text.trim().length > 0
  return false
}
