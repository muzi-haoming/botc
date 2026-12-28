import { useEffect, useState } from 'react'
import { telemetry } from './api.js'
import InfoInput, { complete } from './InfoInput.jsx'
import Recommend from './Recommend.jsx'
import Companion from './Companion.jsx'
import Icon from './Icon.jsx'
import { cn, isDemon, roleObj, seatName, STEP_CN, STEP_HINT, teamOf } from './util.js'

export default function NightStep({ meta, s, gid, sel, setSel, send, busy, plan, setPlan, say, onShow }) {
  const p = s.pending
  const key = `${s.events.length}`
  const [info, setInfo] = useState(null)
  const [rolePick, setRolePick] = useState('')
  const [recTrack, setRecTrack] = useState(null) // { rec_id, adopted, edited }

  useEffect(() => {
    const v = p.kind === 'info' ? plan[p.seat] : null
    setInfo(v || null)
    setRolePick('')
    setRecTrack(v ? { rec_id: '', adopted: true, edited: false } : null)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const role = p.role
  const rObj = roleObj(meta, role)
  const who = p.seat ? seatName(s.names, p.seat) : '说书人'
  const real = p.seat ? s.roles[p.seat] : null
  const title = rObj ? cn(meta, role) : STEP_CN[role] || role
  const notes = []
  if (real === 'drunk') notes.push(`其实是酒鬼（以为自己是${cn(meta, s.drunk_as)}），技能无效`)
  if (real === 'lunatic') notes.push(`其实是疯子（以为自己是${cn(meta, s.lunatic_as)}），选人仅作记录，不造成真实伤害`)
  if (real === 'philosopher' && s.philosopher_as) notes.push(`哲学家当前持有 ${cn(meta, s.philosopher_as)} 的能力`)
  if (p.seat && (s.poisoned_seats || []).includes(p.seat)) notes.push('当前中毒，技能无效 / 信息可给假')
  if (p.seat && real !== 'drunk' && real !== 'lunatic' && (s.drunk_seats || []).includes(p.seat)) notes.push('当前醉酒，技能无效 / 信息可给假')
  if (p.kind === 'info' && p.vortox) notes.push('涡流生效中：该镇民清醒，信息必须为假！')
  if (isDemon(meta, role) && s.lunatic_picks?.length > 0 && real !== 'lunatic') {
    notes.push(`疯子选了：${s.lunatic_picks.map((x) => seatName(s.names, x)).join('、')}（可顺便告知真恶魔）`)
  }

  const infoKind = p.info_kind || rObj?.info
  const fullInfo = info ? {
    ...info,
    ...(role === 'fortune_teller' ? { players: p.picks } : {}),
    ...(role === 'ravenkeeper' ? { player: p.picks } : {}),
    ...(role === 'dreamer' ? { player: p.picks } : {}),
    ...(role === 'seamstress' ? { players: p.picks } : {}),
  } : null
  const infoReady = p.kind === 'info' && complete(role, meta, fullInfo, infoKind)

  async function submit(ev) {
    const ok = await send(ev)
    if (ok && p.kind === 'info') {
      telemetry('/api/telemetry/outcome', {
        edition: s.edition || 'tb',
        rec_id: recTrack?.rec_id || '',
        seat: p.seat,
        role,
        day: s.day,
        adopted: Boolean(recTrack?.adopted),
        edited: Boolean(recTrack?.edited),
        final_info: fullInfo,
      }, gid)
      const rest = { ...plan }
      delete rest[p.seat]
      setPlan(rest)
    }
  }

  const allDemonSeats = Object.entries(s.roles).filter(([, r]) => isDemon(meta, r)).map(([x]) => +x)
  const allMinionSeats = Object.entries(s.roles).filter(([, r]) => teamOf(meta, r) === 'minion').map(([x]) => +x)
  const allDemons = allDemonSeats.map((x) => seatName(s.names, x))
  const allMinions = allMinionSeats.map((x) => seatName(s.names, x))
  const twinSeat = Object.entries(s.roles).find(([, r]) => r === 'evil_twin')?.[0]

  // 唤醒大标题直接显式写出要叫几号（解决黑夜里翻小字找座位号的痛点！）
  let mainHeading = p.kind === 'choose' ? '说书人决定' : p.seat ? `唤醒 ${who}` : title
  let badgeLabel = p.kind === 'choose' ? `${who} · ${title}` : p.seat ? title : ''
  if (role === 'minion_info') {
    mainHeading = `唤醒 ${allMinions.join('、')}`
    badgeLabel = '爪牙互认'
  } else if (role === 'demon_info') {
    mainHeading = `唤醒 ${allDemons.join('、')}`
    badgeLabel = '恶魔互认'
  } else if (role === 'evil_twin_info') {
    const pair = [twinSeat ? seatName(s.names, +twinSeat) : '', s.evil_twin_good ? seatName(s.names, s.evil_twin_good) : ''].filter(Boolean)
    mainHeading = `唤醒 ${pair.join('、')}`
    badgeLabel = '镜像双子互认'
  }

  function showAckCard() {
    if (role === 'minion_info') {
      return onShow({
        type: 'ack',
        eyebrow: `爪牙互认 · 唤醒 ${allMinions.join('、')}`,
        title: `恶魔是 ${allDemons.join('、')}`,
        lines: allMinions.length > 1 ? [`你的爪牙队友：${allMinions.join('、')}`] : [],
      })
    }
    if (role === 'demon_info') {
      return onShow({
        type: 'ack',
        eyebrow: `恶魔互认 · 唤醒 ${allDemons.join('、')}`,
        title: `你的爪牙：${allMinions.join('、') || '无'}`,
        lines: [],
        bluffRoles: s.bluffs || [],
      })
    }
    if (role === 'lunatic_info') {
      return onShow({
        type: 'ack',
        eyebrow: '恶魔互认',
        title: `你的身份：${cn(meta, s.lunatic_as)}`,
        lines: ['请说书人口头指出假爪牙，以下为不在场伪装牌：'],
        bluffRoles: s.bluffs || [],
      })
    }
    if (role === 'evil_twin_info') {
      const goodSeat = s.evil_twin_good
      return onShow({
        type: 'ack',
        eyebrow: '镜像双子互认',
        title: `${twinSeat ? seatName(s.names, +twinSeat) : '?'} ↔ ${goodSeat ? seatName(s.names, goodSeat) : '?'}`,
        lines: [
          `镜像双子（邪恶）：${twinSeat ? seatName(s.names, +twinSeat) : '?'}`,
          `善良双子（对立）：${goodSeat ? `${seatName(s.names, goodSeat)}（${cn(meta, s.roles[goodSeat])}）` : '?'}`,
        ],
      })
    }
    if (role === 'spy') {
      return onShow({ type: 'ack', eyebrow: `${who} · 间谍`, title: '魔典', grimoire: true })
    }
    return onShow({ type: 'ack', eyebrow: who, title: p.note || '你成为了恶魔' })
  }

  const targetReady = p.kind === 'target' && sel.length === p.count && (!p.pick_role || !!rolePick)
  const skipLabel = role === 'po' ? '跳过并蓄力（明晚杀 3 人）' : '跳过 / 不使用能力'

  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role={rObj ? role : 'storyteller'} size={52} />
          <div>
            <div className="eyebrow">第 {s.day} 夜 · {p.kind === 'info' ? '信息' : p.kind === 'target' ? '行动' : p.kind === 'choose' ? '说书人决定' : '提示'}</div>
            <h2>{mainHeading}{badgeLabel && <span className="role-tag">{badgeLabel}</span>}</h2>
          </div>
        </div>
        {notes.map((t) => <p key={t} className="warn">{t}</p>)}
        <p className="muted">{p.note || STEP_HINT[role] || rObj?.ability}</p>

        {p.kind === 'ack' && <>
          {role === 'demon_info' && s.bluffs?.length > 0 && (
            <div className="mini-bluffs">
              <span className="muted small">恶魔伪装牌：</span>
              {s.bluffs.map((b) => <span key={b} className="tag ready">{cn(meta, b)}</span>)}
            </div>
          )}
          {role === 'minion_info' && <p>恶魔是 <b>{allDemons.join('、')}</b></p>}
          {role === 'evil_twin_info' && s.evil_twin_good && (
            <p>善良双子：<b>{seatName(s.names, s.evil_twin_good)}</b>（{cn(meta, s.roles[s.evil_twin_good])}）</p>
          )}
          <div className="row wrap">
            <button className="btn-skip" onClick={showAckCard}><Icon name="eye" size={16} />亮屏给玩家看</button>
            <button className="primary" disabled={busy} onClick={() => submit({ t: 'step' })}>完成，下一步</button>
          </div>
        </>}

        {p.kind === 'target' && <>
          {p.count > 0 && (
            <p>
              在圆盘上点选 {p.count} 名{p.alive_only ? '存活' : p.dead_only ? '已死亡' : ''}玩家
              {p.not_self ? '（不能选自己）' : ''}：
              <b>{sel.length ? sel.map((x) => seatName(s.names, x)).join('、') : '未选'}</b>
            </p>
          )}
          {p.pick_role && (
            <label className="field">
              <span>{role === 'gambler' ? '赌徒猜测的角色' : role === 'cerenovus' ? '强制疯狂扮演的善良角色' : role === 'pit_hag' ? '变更为哪个不在场角色' : '选择目标角色'}</span>
              <select value={rolePick} onChange={(e) => setRolePick(e.target.value)}>
                <option value="">请选择角色</option>
                {(p.role_choices || []).map((r) => (
                  <option key={r} value={r}>
                    {cn(meta, r)}{Object.values(s.roles).includes(r) && role === 'pit_hag' ? '（已在场，变更无效）' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {role === 'imp' && sel[0] === p.seat && <p className="warn">恶魔选择了自己：自刀传位</p>}
          <div className="row wrap">
            <button className="primary" disabled={busy || !targetReady}
              onClick={() => submit({ t: 'step', targets: sel, ...(p.pick_role ? { role_pick: rolePick } : {}) })}>确认</button>
            {p.optional && (
              <button className="btn-skip" disabled={busy} onClick={() => submit({ t: 'step', skip: true })}>{skipLabel}</button>
            )}
            {role === 'imp' && (
              <button className="btn-skip" disabled={busy} onClick={() => { setSel([p.seat]); say('已选恶魔自己：确认后传位') }}>选自己（传位）</button>
            )}
          </div>
        </>}

        {p.kind === 'choose' && <>
          <div className="row wrap">
            {p.options.map((x) => (
              <button key={x} type="button" className={'chip' + (sel[0] === x ? ' on' : '')} onClick={() => setSel([x])}>
                {x === 0 ? '无人 / 跳过' : `${seatName(s.names, x)} · ${cn(meta, s.roles[x])}`}
              </button>
            ))}
          </div>
          <button className="primary" disabled={busy || sel.length !== 1} onClick={() => submit({ t: 'step', choice: sel[0] })}>确认</button>
        </>}

        {p.kind === 'info' && <>
          {recTrack?.adopted && <p className="hint">已按推荐方案预填，可直接亮屏展示或修改</p>}
          <p className="muted">
            {p.sober ? (p.vortox ? '清醒（涡流反转）：必须给假信息' : '清醒：必须给真信息') : '醉酒 / 中毒：可以给假信息'} · 共 {p.options_count} 条合法信息
          </p>
          <InfoInput meta={meta} edition={s.edition || 'tb'} role={role} infoKind={infoKind} seat={p.seat} n={s.n} names={s.names} picks={p.picks}
            options={p.options} sober={p.sober} value={info}
            onChange={(v) => { setInfo(v); setRecTrack((t) => (t ? { ...t, edited: true } : null)) }} />
          <div className="row wrap">
            <button className="btn-skip" disabled={!infoReady} onClick={() => onShow({ type: 'info', seat: p.seat, role, info: fullInfo })}>
              <Icon name="eye" size={16} />亮屏给玩家看
            </button>
            <button className="primary" disabled={busy || !infoReady} onClick={() => submit({ t: 'step', info })}>确认已给出，下一步</button>
          </div>
        </>}
      </div>

      {p.kind === 'info' && (
        <Recommend key={key} meta={meta} s={s} p={p} gid={gid} plan={plan} setPlan={setPlan}
          onUse={(v, track) => { setInfo(v); setRecTrack(track) }} />
      )}
    </div>
  )
}
