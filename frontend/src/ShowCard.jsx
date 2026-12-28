import { useEffect } from 'react'
import Companion from './Companion.jsx'
import Astrolabe from './Astrolabe.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import tokenBlue from './assets/art/token_blue.jpg'
import tokenRed from './assets/art/token_red.jpg'
import { cn, fmtInfo, isEvil, roleObj, seatName, TEAM_CN, teamOf } from './util.js'

function seatPos(i, n, rx = 40.5, ry = 40.5) {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  const nx = Math.cos(a)
  const ny = Math.sin(a)
  return {
    left: `${50 + rx * nx}%`,
    top: `${50 + ry * ny}%`,
    '--nx': nx.toFixed(4),
    '--ny': ny.toFixed(4),
    '--name-gap': ny > 0.82 ? '15px' : '4px',
  }
}

// 线下全屏亮屏展示卡：纯黑遮罩彻底盖住背后魔典，方便直接把平板举给玩家看
export default function ShowCard({ meta, s, card, close }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', key); document.body.style.overflow = '' }
  }, [close])

  if (!card) return null
  const seat = card.seat
  // 发身份时：酒鬼自动看假镇民，疯子自动看假恶魔，绝不暴露真实身份！
  const realRole = seat ? s.roles[seat] : card.role
  const shownRole = card.type === 'role'
    ? (realRole === 'drunk' ? s.drunk_as : realRole === 'lunatic' ? s.lunatic_as : (card.role || realRole))
    : (card.role || realRole)
  const rObj = roleObj(meta, shownRole)
  const infoStr = card.type === 'info' ? fmtInfo(meta, shownRole, card.info, s.names) : ''
  const isMultiline = infoStr.includes('\n')
  const bluffRoles = Array.isArray(card.bluffRoles) ? card.bluffRoles.filter(Boolean) : []

  return (
    <div className="show-card" role="dialog" aria-modal="true" aria-label="全屏展示卡">
      <div className={'show-card-inner ornate-box' + (card.grimoire || bluffRoles.length > 0 ? ' show-grim-wide' : '')}>
        <CornerFiligree />
        {card.eyebrow && <div className="eyebrow">{card.eyebrow}</div>}
        <OrnamentDivider />

        {card.type === 'role' && rObj && <>
          <div className="eyebrow">{seatName(s.names, seat)} · 你的身份</div>
          <Companion role={shownRole} team={rObj.team} mood="awake" size={140} />
          <div className={'show-team ' + rObj.team}>{TEAM_CN[rObj.team]}</div>
          <h1 className={'show-big ' + rObj.team}>{rObj.cn}</h1>
          <p className="show-ability">{rObj.ability}</p>
        </>}

        {card.type === 'info' && <>
          <div className="eyebrow">{seat ? `${seatName(s.names, seat)} · ` : ''}{rObj ? rObj.cn : '信息'}</div>
          {rObj && <Companion role={shownRole} team={rObj.team} mood="awake" size={110} />}
          {isMultiline ? (
            <div className="show-multiline">
              {infoStr.split('\n').map((line, i) => <p key={i} className="show-line-big">{line}</p>)}
            </div>
          ) : (
            <h1 className="show-big info-text">{infoStr}</h1>
          )}
        </>}

        {card.type === 'ack' && <>
          <h1 className={'show-big' + (card.grimoire ? ' show-grim-title' : '')}>{card.title}</h1>
          {card.lines?.map((line, i) => <p key={i} className="show-line">{line}</p>)}
          {bluffRoles.length > 0 && (
            <div className="show-bluffs-wrap">
              <div className="eyebrow" style={{ marginBottom: 12 }}>不在场好人角色（恶魔伪装牌）</div>
              <div className="show-bluff-cards">
                {bluffRoles.map((r) => {
                  const bo = roleObj(meta, r)
                  if (!bo) return null
                  return (
                    <div key={r} className={'bluff-card ' + bo.team}>
                      <Companion role={r} size={86} />
                      <div className="bluff-name">{bo.cn}</div>
                      <div className={'bluff-team ' + bo.team}>{TEAM_CN[bo.team]}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {card.grimoire && <SpyGrimoireRing meta={meta} s={s} />}
        </>}

        <div className="show-actions">
          {card.onNext && <button className="primary big" onClick={card.onNext}>{card.nextLabel || '下一位'}</button>}
          <button className={card.onNext ? 'ghost big' : 'primary big'} onClick={close}>已看，收起返回魔典</button>
        </div>
      </div>
    </div>
  )
}

function SpyGrimoireRing({ meta, s }) {
  const n = s.n
  const small = n > 10
  const drunkSeat = Object.entries(s.roles).find(([, r]) => r === 'drunk')?.[0]
  return (
    <div className="spy-grim-wrap">
      <div className="ring spy-ring">
        <Astrolabe phase={s.phase} />
        {Array.from({ length: n }, (_, i) => {
          const x = i + 1
          const role = s.roles[x]
          const dead = !s.alive.includes(x)
          const pos = seatPos(i, n)
          const tok = isEvil(meta, role) ? tokenRed : tokenBlue
          const marks = []
          if ((s.poisoned_seats || []).includes(x) || s.poisoned === x) marks.push(['毒', 'poison'])
          if ((s.protected_seats || []).includes(x) || s.protected === x) marks.push(['护', 'protect'])
          if ((s.drunk_seats || []).includes(x) || role === 'drunk') marks.push(['醉', 'drunk'])
          if (s.red_herring === x) marks.push(['扰', 'herring'])
          if (Object.values(s.master || {}).includes(x)) marks.push(['主', 'master'])
          if (dead && s.ghost.includes(x)) marks.push(['票', 'ghost'])
          const cls = ['seat', 'medallion', teamOf(meta, role), dead && 'dead', small && 'small', n >= 13 && 'tiny'].filter(Boolean).join(' ')
          return (
            <div key={x} className={cls} style={{ ...pos, '--tok-img': `url(${tok})` }}>
              <span className="num">{x}</span>
              <Companion role={role} size={42} />
              <span className="role">{cn(meta, role)}</span>
              {s.names[x - 1] !== `${x}号` && <span className="name under-name">{s.names[x - 1]}</span>}
              {marks.length > 0 && (
                <span className="marks">{marks.map(([t, c]) => <i key={c} className={c}>{t}</i>)}</span>
              )}
            </div>
          )
        })}
      </div>
      <div className="spy-grim-notes">
        {drunkSeat && <span>酒鬼（{drunkSeat}号）以为自己是 <b>{cn(meta, s.drunk_as)}</b></span>}
        {s.bluffs?.length > 0 && <span>恶魔伪装：<b>{s.bluffs.map((b) => cn(meta, b)).join('、')}</b></span>}
      </div>
    </div>
  )
}
