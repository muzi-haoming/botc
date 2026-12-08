import { useState } from 'react'

export const EVIL = new Set(['poisoner', 'spy', 'scarlet_woman', 'baron', 'imp'])
const pct = x => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '—')

// 把一条信息写成人话
export function fmtInfo(v, roles) {
  if (!v || typeof v !== 'object') return JSON.stringify(v)
  if (v.none) return '场上没有外来者'
  const parts = []
  if (v.players) parts.push(`${v.players.join('、')}号`)
  if (v.role) parts.push(roles[v.role] || v.role)
  if (v.number != null) parts.push(`数字 ${v.number}`)
  if (v.yes != null) parts.push(v.yes ? '有恶魔' : '没有恶魔')
  return parts.join(' · ')
}

export function Grimoire({ sc }) {
  const R = 130, C = 165
  const slotSet = new Set(sc.slots.map(s => s.seat))
  const dead = Object.fromEntries(sc.deaths.map(d => [d.seat, d.when]))
  return (
    <svg viewBox="0 0 330 330" className="grimoire" role="img" aria-label="魔典座位图">
      <circle cx={C} cy={C} r={R} className="ring" />
      <text x={C} y={C - 6} className="center">第 {sc.night} 夜</text>
      <text x={C} y={C + 14} className="center sub">{sc.n} 人局</text>
      {sc.seats.map((p, i) => {
        const a = (i / sc.n) * 2 * Math.PI - Math.PI / 2
        const x = C + R * Math.cos(a), y = C + R * Math.sin(a)
        const cls = ['seat', EVIL.has(p.role) ? 'evil' : 'good', dead[p.seat] && 'dead', slotSet.has(p.seat) && 'slot'].filter(Boolean).join(' ')
        return (
          <g key={p.seat} transform={`translate(${x},${y})`}>
            <title>{`${p.seat}号 ${p.role_cn}${p.claim !== p.role ? `（声称${p.claim_cn}）` : ''}${dead[p.seat] ? ' · 已死亡' : ''}`}</title>
            {sc.target === p.seat && <circle r="31" className="target" />}
            <circle r="26" className={cls} />
            <text y="-8" className="seatno">{p.seat}</text>
            <text y="6" className="rolename">{p.role_cn}</text>
            {p.claim !== p.role && <text y="18" className="claim">称{p.claim_cn}</text>}
            {sc.poisoned === p.seat && <text x="20" y="-18" className="badge">毒</text>}
            {p.role === 'drunk' && <text x="-24" y="-18" className="badge">醉</text>}
            {dead[p.seat] && <text x="22" y="22" className="badge">✝</text>}
          </g>
        )
      })}
    </svg>
  )
}

// ---------- 规则页 ----------
export function RulesView({ base }) {
  return (
    <section>
      <h2>{base.edition.name} <span className="muted small">{base.edition.en}</span></h2>
      <p className="lead">{base.edition.intro}</p>
      <div className="rule-grid">
        {base.rules.map(r => (
          <div key={r.title} className="claim-card">
            <h3>{r.title}</h3>
            <ul className="hist">{r.items.map(t => <li key={t}>{t}</li>)}</ul>
          </div>
        ))}
      </div>
      <h3>人数配置</h3>
      <table className="tbl matrix narrow">
        <thead><tr><th>人数</th><th>镇民</th><th>外来者</th><th>爪牙</th><th>恶魔</th></tr></thead>
        <tbody>{base.composition.map(c => <tr key={c.players}><td>{c.players}</td><td>{c.townsfolk}</td><td>{c.outsider}</td><td>{c.minion}</td><td>{c.demon}</td></tr>)}</tbody>
      </table>
      <p className="muted small">男爵在场时，镇民减 2、外来者加 2。</p>
      <h3>夜晚行动顺序</h3>
      {[['first', '首夜'], ['other', '其他夜晚']].map(([k, t]) => (
        <p key={k} className="order"><b>{t}</b>　{base.night_order[k].map(r => r.cn).join(' → ')}</p>
      ))}
    </section>
  )
}

// ---------- 角色页 ----------
export function RolesView({ base }) {
  const teams = [...new Set(base.roles.map(r => r.team))]
  return (
    <section>
      {teams.map(t => {
        const rs = base.roles.filter(r => r.team === t)
        return (
          <div key={t}>
            <h2>{rs[0].team_cn} <span className="muted small">{rs[0].side}阵营 · {rs.length} 个</span></h2>
            <div className="role-grid">
              {rs.map(r => (
                <div key={r.id} className={`role-card ${r.side === '邪恶' ? 'evil' : 'good'}`}>
                  <div className="role-head"><b>{r.cn}</b><span className="muted small">{r.id}</span><span className="chip">{r.when}</span></div>
                  <p>{r.ability}</p>
                  <p className="muted small">说书人：{r.tip}</p>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

// ---------- 对局页：10 局 × 第 1–4 夜 ----------
export function GamesView({ base, roles }) {
  const [gi, setGi] = useState(0)
  const [ni, setNi] = useState(0)
  const g = base.games[gi], sc = g.nights[ni]
  const evilSeat = new Set(sc.seats.filter(p => EVIL.has(p.role)).map(p => p.seat))
  const claimOf = s => sc.seats[s - 1].claim_cn
  const byNight = {}
  for (const h of sc.history) (byNight[h.night] ??= []).push(h)
  const ref = sc.reference
  return (
    <section>
      <div className="game-pick">
        {base.games.map((x, i) => (
          <button key={x.id} className={i === gi ? 'on' : ''} onClick={() => { setGi(i); setNi(0) }}>
            <b>第 {i + 1} 局</b><span>{x.title}</span>
          </button>
        ))}
      </div>

      <div className="timeline">
        {g.nights.map((nt, i) => [
          i > 0 && <div key={`d${i}`} className="tl-day">{nt.events.find(e => e.startsWith(`第${i}天`))?.replace(`第${i}天：`, '') || ''}<span className="muted small">第{i}天</span></div>,
          <button key={nt.id} className={`tl-night ${i === ni ? 'on' : ''}`} onClick={() => setNi(i)}>
            <b>第{nt.night}夜</b><span className="small">{nt.slots.length} 个信息位</span>
          </button>,
        ])}
      </div>

      <div className="scene">
        <div>
          <Grimoire sc={sc} />
          <p className="muted small legend">金边 = 今晚有信息位 · 虚线圈 = 误导目标 · 毒/醉 = 信息可造假 · ✝ = 已死亡。鼠标悬停座位看详情。</p>
        </div>
        <div className="scene-info">
          <p className="goal"><b>说书人目标</b>　{sc.goal}</p>
          <h4>今晚发生了什么</h4>
          <ul className="hist">{sc.events.filter(e => e.startsWith(`第${sc.night}夜`)).map(e => <li key={e}>{e}</li>)}
            {!sc.events.some(e => e.startsWith(`第${sc.night}夜`)) && <li className="muted">首夜恶魔不杀人</li>}</ul>
          <h4>今晚的信息位</h4>
          <table className="tbl">
            <thead><tr><th>座位</th><th>约束</th><th>合法信息</th><th>参考说书人给出</th></tr></thead>
            <tbody>
              {sc.slots.map(s => (
                <tr key={s.seat}>
                  <td>{s.seat}号 {s.role_cn}{s.pick != null && <div className="muted small">玩家选了 {[].concat(s.pick).join('、')}号</div>}</td>
                  <td className={s.must_true ? 'bad' : 'ok'}>{s.must_true ? '必须为真' : '可造假'}</td>
                  <td>
                    <div className="opts">{s.options.slice(0, 6).map((o, i) => <code key={i}>{fmtInfo(o, roles)}</code>)}</div>
                    <span className="muted small">共 {s.n_options} 种{s.n_options > 6 ? '，只显示前 6 种' : ''}</span>
                  </td>
                  <td>{fmtInfo(ref.infos[s.seat], roles)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="kv">参考说书人（30 组随机合法信息中最平衡的一组）：好人胜率 <b>{pct(ref.win)}</b> · 平衡分 <b>{ref.balance.toFixed(2)}</b> · 自洽世界 <b>{ref.worlds}</b> · 真恶魔后验 <b>{pct(ref.p_true_demon)}</b></p>

          <h4>好人已掌握的信息 <span className="muted small">（前几夜；红色为邪恶玩家编的假报）</span></h4>
          {!sc.history.length ? <p className="muted small">首夜，还没有公开信息。</p> :
            Object.entries(byNight).map(([n, hs]) => (
              <div key={n} className="hist-night">
                <span className="chip">第{n}夜</span>
                <ul className="hist">{hs.map((h, i) => (
                  <li key={i} className={evilSeat.has(h.seat) ? 'lie' : ''}>{h.seat}号（声称{claimOf(h.seat)}）：{fmtInfo(h.info, roles)}</li>
                ))}</ul>
              </div>
            ))}
          {g.nights.slice(1, ni + 1).length > 0 && (
            <><h4>白天与夜晚事件</h4>
              <ul className="hist">{g.nights.slice(0, ni + 1).flatMap(nt => nt.events).map(e => <li key={e}>{e}</li>)}</ul></>
          )}
          <details><summary>这一夜发给模型的 prompt（合理架构）</summary><pre>{sc.prompt.pipeline}</pre></details>
        </div>
      </div>
    </section>
  )
}
