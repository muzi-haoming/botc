import { useEffect, useState } from 'react'
import InfoInput, { complete } from './InfoInput.jsx'
import Recommend from './Recommend.jsx'
import Companion, { ST_LINES } from './Companion.jsx'
import { cn, seatName, STEP_CN, STEP_HINT } from './util.js'

export default function NightStep({ meta, s, sel, setSel, send, busy, plan, setPlan, say, wake }) {
  const p = s.pending
  const key = `${s.events.length}`
  const [info, setInfo] = useState(null)
  const [fromPlan, setFromPlan] = useState(false)

  // 进入信息位时：如果推荐方案里有这个座位，预填
  useEffect(() => {
    const v = p.kind === 'info' ? plan[p.seat] : null
    setInfo(v || null)
    setFromPlan(!!v)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // 玩家在手机上选了目标：自动填到圆盘上（说书人还没手动选的时候）
  const prop = p.seat ? s.proposals?.[p.seat] : null
  const propKey = JSON.stringify(prop?.targets || null)
  useEffect(() => {
    if (p.kind === 'target' && prop?.targets) setSel(prop.targets)
  }, [propKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const online = (x) => s.online?.includes(x)

  const role = p.role
  const who = p.seat ? seatName(s.names, p.seat) : '说书人'
  const real = p.seat ? s.roles[p.seat] : null
  const title = meta.roles[role] ? cn(meta, role) : STEP_CN[role]
  const notes = []
  if (real === 'drunk') notes.push(`其实是酒鬼（以为自己是${cn(meta, s.drunk_as)}），技能无效`)
  if (p.seat && s.poisoned === p.seat) notes.push('今晚中毒，技能无效')
  const evilAwake = p.kind === 'ack' && !p.seat
    ? Object.entries(s.roles).filter(([, r]) => meta.roles[r].team === (role === 'minion_info' ? 'minion' : 'demon')).map(([x]) => +x) : []

  async function submit(ev) {
    const ok = await send(ev)
    if (ok && p.kind === 'info') {
      const rest = { ...plan }
      delete rest[p.seat]
      setPlan(rest)
    }
  }

  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role="storyteller" mood="awake" size={66} lines={ST_LINES}
            say={p.wakes?.length > 0 && !p.woken ? '等上一位闭好眼，再叫下一位。' : { target: `轻轻唤醒${who}……`, info: `该给${who}一条信息了。`, choose: '这一步，由你来决定。', ack: p.seat ? `让${who}睁眼看看。` : '让他们睁眼，互相认识。' }[p.kind]} />
          <div>
            <div className="eyebrow">第 {s.day} 夜 · {p.kind === 'info' ? '信息' : p.kind === 'target' ? '行动' : p.kind === 'choose' ? '说书人决定' : '提示'}</div>
            <h2>{p.kind === 'choose' ? '说书人决定' : p.seat ? `唤醒 ${who}` : title}<span className="role-tag">{p.kind === 'choose' ? `${who} · ${title}` : p.seat ? title : ''}</span></h2>
          </div>
        </div>
        {p.wakes?.length > 0 && !p.woken && (
          <div className="wake-gate">
            <p>{s.events.at(-1)?.t === 'step' ? '先确认上一位已经闭眼（或戴好面具），再' : ''}唤醒{p.wakes.map((x) => seatName(s.names, x)).join('、')}：点了之后对方手机才会亮起。
              {!p.wakes.some(online) && <span className="muted">（不在线：线下当面进行，可以不点）</span>}</p>
            <button className="primary" disabled={busy} onClick={wake}>{s.events.at(-1)?.t === 'step' ? '已闭眼，' : ''}唤醒{p.wakes.length > 1 ? ` ${p.wakes.length} 人` : ` ${p.wakes[0]} 号`}</button>
          </div>
        )}
        {notes.map((t) => <p key={t} className="warn">{t}</p>)}
        <p className="muted">{p.note || STEP_HINT[role] || meta.roles[role]?.ability}</p>

        {p.kind === 'ack' && <>
          {(p.seat ? [p.seat] : evilAwake).map((x) => (
            <p key={x} className="small">{seatName(s.names, x)}：{s.proposals?.[x]?.ack ? <b className="ok">已在手机上确认</b>
              : online(x) ? <span className="muted">手机上已提示，等待确认（也可以直接继续）</span> : <span className="muted">不在线（线下当面告知）</span>}</p>
          ))}
          {role === 'demon_info' && s.bluffs?.length > 0 && <p>伪装：{s.bluffs.map((b) => cn(meta, b)).join('、')}</p>}
          {role === 'minion_info' && <p>恶魔是 {Object.entries(s.roles).filter(([, r]) => r === 'imp').map(([x]) => seatName(s.names, +x)).join('、')}</p>}
          <button className="primary" disabled={busy} onClick={() => submit({ t: 'step' })}>完成，下一步</button>
        </>}

        {p.kind === 'target' && <>
          <p className="small">{prop?.targets ? <b className="ok">玩家已选：{prop.targets.map((x) => seatName(s.names, x)).join('、')}（已填到圆盘，可修改）</b>
            : online(p.seat) ? <span className="muted">等待玩家在手机上选择…（也可以直接替他点）</span> : <span className="muted">玩家不在线：当面问他选谁</span>}</p>
          <p>在圆盘上点选 {p.count} 名玩家{p.not_self ? '（不能选自己）' : ''}：
            <b>{sel.length ? sel.map((x) => seatName(s.names, x)).join('、') : '未选'}</b></p>
          {role === 'imp' && sel[0] === p.seat && <p className="warn">恶魔选择了自己：自刀传位</p>}
          <button className="primary" disabled={busy || sel.length !== p.count} onClick={() => submit({ t: 'step', targets: sel })}>确认</button>
          {role === 'imp' && <button className="ghost" disabled={busy} onClick={() => { setSel([p.seat]); say('已选恶魔自己：确认后传位') }}>选自己（传位）</button>}
        </>}

        {p.kind === 'choose' && <>
          <div className="row wrap">
            {p.options.map((x) => (
              <button key={x} className={'chip' + (sel[0] === x ? ' on' : '')} onClick={() => setSel([x])}>{seatName(s.names, x)} · {cn(meta, s.roles[x])}</button>
            ))}
          </div>
          <button className="primary" disabled={busy || sel.length !== 1} onClick={() => submit({ t: 'step', choice: sel[0] })}>确认</button>
        </>}

        {p.kind === 'info' && <>
          {online(p.seat) && <p className="small muted">确认后信息会以卡片形式推送到玩家手机</p>}
          {fromPlan && <p className="hint">已按推荐方案预填，可以修改</p>}
          <p className="muted">{p.sober ? '清醒：必须给真信息' : '醉酒 / 中毒：可以给假信息'} · 共 {p.options_count} 条合法信息</p>
          <InfoInput meta={meta} role={role} seat={p.seat} n={s.n} names={s.names} picks={p.picks}
            options={p.options} sober={p.sober} value={info} onChange={(v) => { setInfo(v); setFromPlan(false) }} />
          <button className="primary" disabled={busy || !complete(role, meta, { ...info, ...(role === 'fortune_teller' ? { players: p.picks } : {}), ...(role === 'ravenkeeper' ? { player: p.picks } : {}) })}
            onClick={() => submit({ t: 'step', info })}>给出信息</button>
        </>}
      </div>

      {p.kind === 'info' && (
        <Recommend key={key} meta={meta} s={s} p={p} plan={plan} setPlan={setPlan} onUse={(v) => { setInfo(v); setFromPlan(true) }} />
      )}
    </div>
  )
}
