import { useEffect } from 'react'
import Companion from './Companion.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import { cn, fmtInfo, seatName, TEAM_CN } from './util.js'

// 线下全屏亮屏展示卡：纯黑遮罩彻底盖住背后魔典，方便直接把平板举给玩家看
// card = { type: 'role' | 'info' | 'ack' | 'deal', seat?, role?, info?, note?, bluffs?, evilSeats?, grimoire?, onNext?, nextLabel? }
export default function ShowCard({ meta, s, card, close }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', key); document.body.style.overflow = '' }
  }, [close])

  if (!card) return null
  const seat = card.seat
  // 发身份时，酒鬼必须看到他以为的镇民，绝不暴露“酒鬼”
  const realRole = seat ? s.roles[seat] : card.role
  const shownRole = card.type === 'role' && realRole === 'drunk' ? s.drunk_as : (card.role || realRole)
  const roleObj = shownRole ? meta.roles[shownRole] : null

  return (
    <div className="show-card" role="dialog" aria-modal="true" aria-label="全屏展示卡">
      <div className="show-card-inner ornate-box">
        <CornerFiligree />
        {card.eyebrow && <div className="eyebrow">{card.eyebrow}</div>}
        <OrnamentDivider />

        {card.type === 'role' && roleObj && <>
          <div className="eyebrow">{seatName(s.names, seat)} · 你的身份</div>
          <Companion role={shownRole} team={roleObj.team} mood="awake" size={140} />
          <div className={'show-team ' + roleObj.team}>{TEAM_CN[roleObj.team]}</div>
          <h1 className={'show-big ' + roleObj.team}>{roleObj.cn}</h1>
          <p className="show-ability">{roleObj.ability}</p>
        </>}

        {card.type === 'info' && <>
          <div className="eyebrow">{seat ? `${seatName(s.names, seat)} · ` : ''}{roleObj ? roleObj.cn : '夜晚信息'}</div>
          {roleObj && <Companion role={shownRole} team={roleObj.team} mood="awake" size={110} />}
          <h1 className="show-big info-text">{fmtInfo(meta, shownRole, card.info, s.names)}</h1>
        </>}

        {card.type === 'ack' && <>
          <h1 className="show-big">{card.title}</h1>
          {card.lines?.map((line, i) => <p key={i} className="show-line">{line}</p>)}
          {card.grimoire && (
            <ul className="show-grim">
              {Object.entries(s.roles).map(([x, r]) => (
                <li key={x}>
                  <span className="num">{x}</span>
                  <span>{s.names[+x - 1]}</span>
                  <b className={meta.roles[r].team}>{cn(meta, r)}</b>
                  {r === 'drunk' && <span className="tag">以为{cn(meta, s.drunk_as)}</span>}
                  {+x === s.poisoned && <span className="tag">毒</span>}
                  {+x === s.red_herring && <span className="tag">红鲱鱼</span>}
                </li>
              ))}
            </ul>
          )}
        </>}

        <div className="show-actions">
          {card.onNext && <button className="primary big" onClick={card.onNext}>{card.nextLabel || '下一位'}</button>}
          <button className={card.onNext ? 'ghost big' : 'primary big'} onClick={close}>已看，收起返回魔典</button>
        </div>
      </div>
    </div>
  )
}
