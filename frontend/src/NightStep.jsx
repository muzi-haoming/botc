import { useEffect, useState } from 'react'
import { telemetry } from './api.js'
import InfoInput, { complete } from './InfoInput.jsx'
import Recommend from './Recommend.jsx'
import Companion, { ST_LINES } from './Companion.jsx'
import Icon from './Icon.jsx'
import { cn, seatName, STEP_CN, STEP_HINT } from './util.js'

export default function NightStep({ meta, s, sel, setSel, send, busy, plan, setPlan, say, onShow }) {
  const p = s.pending
  const key = `${s.events.length}`
  const [info, setInfo] = useState(null)
  const [recTrack, setRecTrack] = useState(null) // { rec_id, adopted, edited }

  // 进入信息位时：如果上一步采用的方案里有这个座位，自动预填
  useEffect(() => {
    const v = p.kind === 'info' ? plan[p.seat] : null
    setInfo(v || null)
    setRecTrack(v ? { rec_id: '', adopted: true, edited: false } : null)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const role = p.role
  const who = p.seat ? seatName(s.names, p.seat) : '说书人'
  const real = p.seat ? s.roles[p.seat] : null
  const title = meta.roles[role] ? cn(meta, role) : STEP_CN[role]
  const notes = []
  if (real === 'drunk') notes.push(`其实是酒鬼（以为自己是${cn(meta, s.drunk_as)}），技能无效`)
  if (p.seat && s.poisoned === p.seat) notes.push('今晚中毒，技能无效')

  const fullInfo = info ? {
    ...info,
    ...(role === 'fortune_teller' ? { players: p.picks } : {}),
    ...(role === 'ravenkeeper' ? { player: p.picks } : {}),
  } : null
  const infoReady = p.kind === 'info' && complete(role, meta, fullInfo)

  async function submit(ev) {
    const ok = await send(ev)
    if (ok && p.kind === 'info') {
      telemetry('/api/telemetry/outcome', {
        rec_id: recTrack?.rec_id || '',
        seat: p.seat,
        role,
        day: s.day,
        adopted: Boolean(recTrack?.adopted),
        edited: Boolean(recTrack?.edited),
        final_info: fullInfo,
      })
      const rest = { ...plan }
      delete rest[p.seat]
      setPlan(rest)
    }
  }

  function showAckCard() {
    if (role === 'minion_info') {
      const demons = Object.entries(s.roles).filter(([, r]) => r === 'imp').map(([x]) => seatName(s.names, +x))
      const minions = Object.entries(s.roles).filter(([, r]) => meta.roles[r].team === 'minion').map(([x]) => seatName(s.names, +x))
      return onShow({
        type: 'ack',
        eyebrow: '爪牙互认',
        title: `恶魔是 ${demons.join('、')}`,
        lines: minions.length > 1 ? [`你的爪牙队友：${minions.join('、')}`] : [],
      })
    }
    if (role === 'demon_info') {
      const minions = Object.entries(s.roles).filter(([, r]) => meta.roles[r].team === 'minion').map(([x]) => seatName(s.names, +x))
      return onShow({
        type: 'ack',
        eyebrow: '恶魔互认',
        title: `你的爪牙：${minions.join('、') || '无'}`,
        lines: s.bluffs?.length ? [`不在场好人（伪装）：${s.bluffs.map((b) => cn(meta, b)).join('、')}`] : [],
      })
    }
    if (role === 'spy') {
      return onShow({ type: 'ack', eyebrow: `${who} · 间谍`, title: '魔典', grimoire: true })
    }
    return onShow({ type: 'ack', eyebrow: who, title: p.note || '你成为了小恶魔' })
  }

  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role="storyteller" mood="awake" size={66} lines={ST_LINES}
            say={{ target: `拍醒 ${who}，让他指目标。`, info: `准备好后，亮屏给 ${who} 看信息。`, choose: '这一步，由你来决定。', ack: p.seat ? `唤醒 ${who} 亮屏展示。` : '唤醒他们互相认识。' }[p.kind]} />
          <div>
            <div className="eyebrow">第 {s.day} 夜 · {p.kind === 'info' ? '信息' : p.kind === 'target' ? '行动' : p.kind === 'choose' ? '说书人决定' : '提示'}</div>
            <h2>{p.kind === 'choose' ? '说书人决定' : p.seat ? `唤醒 ${who}` : title}<span className="role-tag">{p.kind === 'choose' ? `${who} · ${title}` : p.seat ? title : ''}</span></h2>
          </div>
        </div>
        {notes.map((t) => <p key={t} className="warn">{t}</p>)}
        <p className="muted">{p.note || STEP_HINT[role] || meta.roles[role]?.ability}</p>

        {p.kind === 'ack' && <>
          {role === 'demon_info' && s.bluffs?.length > 0 && <p>伪装：{s.bluffs.map((b) => cn(meta, b)).join('、')}</p>}
          {role === 'minion_info' && <p>恶魔是 {Object.entries(s.roles).filter(([, r]) => r === 'imp').map(([x]) => seatName(s.names, +x)).join('、')}</p>}
          <div className="row wrap">
            <button className="ghost" onClick={showAckCard}><Icon name="eye" size={16} />亮屏给玩家看</button>
            <button className="primary" disabled={busy} onClick={() => submit({ t: 'step' })}>完成，下一步</button>
          </div>
        </>}

        {p.kind === 'target' && <>
          <p>在圆盘上点选 {p.count} 名玩家{p.not_self ? '（不能选自己）' : ''}：
            <b>{sel.length ? sel.map((x) => seatName(s.names, x)).join('、') : '未选'}</b></p>
          {role === 'imp' && sel[0] === p.seat && <p className="warn">恶魔选择了自己：自刀传位</p>}
          <div className="row wrap">
            <button className="primary" disabled={busy || sel.length !== p.count} onClick={() => submit({ t: 'step', targets: sel })}>确认</button>
            {role === 'imp' && <button className="ghost" disabled={busy} onClick={() => { setSel([p.seat]); say('已选恶魔自己：确认后传位') }}>选自己（传位）</button>}
          </div>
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
          {recTrack?.adopted && <p className="hint">已按推荐方案预填，可直接亮屏展示或修改</p>}
          <p className="muted">{p.sober ? '清醒：必须给真信息' : '醉酒 / 中毒：可以给假信息'} · 共 {p.options_count} 条合法信息</p>
          <InfoInput meta={meta} role={role} seat={p.seat} n={s.n} names={s.names} picks={p.picks}
            options={p.options} sober={p.sober} value={info}
            onChange={(v) => { setInfo(v); setRecTrack((t) => (t ? { ...t, edited: true } : null)) }} />
          <div className="row wrap">
            <button className="ghost" disabled={!infoReady} onClick={() => onShow({ type: 'info', seat: p.seat, role, info: fullInfo })}>
              <Icon name="eye" size={16} />亮屏给玩家看
            </button>
            <button className="primary" disabled={busy || !infoReady} onClick={() => submit({ t: 'step', info })}>确认已给出，下一步</button>
          </div>
        </>}
      </div>

      {p.kind === 'info' && (
        <Recommend key={key} meta={meta} s={s} p={p} plan={plan} setPlan={setPlan}
          onUse={(v, track) => { setInfo(v); setRecTrack(track) }} />
      )}
    </div>
  )
}
