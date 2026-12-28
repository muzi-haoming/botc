import { useEffect, useMemo, useState } from 'react'
import Companion from './Companion.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import { isEvil, roleObj, seatName, TEAM_CN } from './util.js'

const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ', 'ⅩⅢ', 'ⅩⅣ', 'ⅩⅤ']

// 线下盲抽发牌全屏桌：平板传圈，玩家自点牌背翻开看身份后收起；开局首步前可按实抽结果自动锁定座位
export default function DealDraw({ meta, s, onApplyRoles, close }) {
  const canReorder = (s.events?.length || 0) <= 1
  const n = s.n

  // 内部洗牌，每张盲牌对应一个真实角色
  const deck = useMemo(() => {
    const arr = Array.from({ length: n }, (_, i) => s.roles[i + 1])
    if (!canReorder) return arr
    const copy = [...arr]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
    return copy
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [turn, setTurn] = useState(1) // 当前轮到第几号玩家抽牌 (1..n)，>n 表示全员完成
  const [pickedCardIdx, setPickedCardIdx] = useState(null) // 当前正翻开的牌背索引
  const [drawnMap, setDrawnMap] = useState({}) // { cardIdx: seatNum }
  const [seatRoles, setSeatRoles] = useState({}) // { seatNum: role }
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  function pickCard(idx) {
    if (turn > n || drawnMap[idx]) return
    setPickedCardIdx(idx)
  }

  function finishTurn() {
    if (pickedCardIdx == null) return
    const realRole = deck[pickedCardIdx]
    setDrawnMap((m) => ({ ...m, [pickedCardIdx]: turn }))
    setSeatRoles((m) => ({ ...m, [turn]: realRole }))
    setPickedCardIdx(null)
    setTurn((t) => t + 1)
  }

  async function confirmAndApply() {
    if (!canReorder || !onApplyRoles) return close()
    setApplying(true)
    try {
      const nextRoles = Array.from({ length: n }, (_, i) => seatRoles[i + 1])
      // 保留干扰项 / 善良双子指向原来的同一角色（若对应角色为善良），否则自动落回首位善良玩家
      const origRhRole = s.red_herring ? s.roles[s.red_herring] : null
      const origTwinRole = s.evil_twin_good ? s.roles[s.evil_twin_good] : null
      const firstGood = nextRoles.findIndex((r) => !isEvil(meta, r)) + 1
      let nextRh = s.red_herring
      if (origRhRole) {
        const idx = nextRoles.indexOf(origRhRole)
        nextRh = idx >= 0 && !isEvil(meta, nextRoles[idx]) ? idx + 1 : firstGood
      }
      let nextTwin = s.evil_twin_good
      if (origTwinRole) {
        const idx = nextRoles.indexOf(origTwinRole)
        nextTwin = idx >= 0 && !isEvil(meta, nextRoles[idx]) ? idx + 1 : firstGood
      }
      await onApplyRoles(nextRoles, nextRh, nextTwin)
      close()
    } finally {
      setApplying(false)
    }
  }

  // 正在翻牌展示给当前玩家看（酒鬼自动显示假镇民，疯子自动显示假恶魔！）
  if (pickedCardIdx != null) {
    const realRole = deck[pickedCardIdx]
    const shownRole = realRole === 'drunk' ? s.drunk_as : realRole === 'lunatic' ? s.lunatic_as : realRole
    const rObj = roleObj(meta, shownRole)
    return (
      <div className="show-card" role="dialog" aria-modal="true" aria-label="盲抽身份展示">
        <div className="show-card-inner ornate-box">
          <CornerFiligree />
          <div className="eyebrow">{seatName(s.names, turn)} · 你抽到的身份</div>
          <OrnamentDivider />
          {rObj && <>
            <Companion role={shownRole} team={rObj.team} mood="awake" size={140} />
            <div className={'show-team ' + rObj.team}>{TEAM_CN[rObj.team]}</div>
            <h1 className={'show-big ' + rObj.team}>{rObj.cn}</h1>
            <p className="show-ability">{rObj.ability}</p>
          </>}
          <div className="show-actions">
            <button className="primary big" onClick={finishTurn}>
              {turn < n ? `我记住了，翻回传给 ${seatName(s.names, turn + 1)}` : '我记住了，完成全员抽牌'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const allDone = turn > n

  return (
    <div className="show-card" role="dialog" aria-modal="true" aria-label="线下盲抽发牌">
      <div className="show-card-inner ornate-box show-grim-wide deal-draw-box">
        <CornerFiligree />
        <div className="eyebrow">线下盲抽发身份 · 魔典已彻底隐藏</div>
        <OrnamentDivider />

        {!allDone ? (
          <>
            <h2 className="draw-title">请 <b>{seatName(s.names, turn)}</b> 接过平板，任点一张牌背抽身份</h2>
            <p className="muted small">进度：{turn - 1} / {n} 人已抽 · 酒鬼与疯子将自动显示伪装身份，绝不穿帮</p>
            <div className="draw-grid">
              {deck.map((_, idx) => {
                const takenBy = drawnMap[idx]
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={Boolean(takenBy)}
                    className={'draw-card' + (takenBy ? ' taken' : '')}
                    onClick={() => pickCard(idx)}
                  >
                    <span className="draw-roman">{ROMAN[idx] || idx + 1}</span>
                    <span className="draw-mark">{takenBy ? `已由 ${takenBy}号 抽取` : '点击翻牌'}</span>
                  </button>
                )
              })}
            </div>
            <div className="show-actions">
              <button className="ghost" onClick={close}>取消退出（不改动原座位）</button>
            </div>
          </>
        ) : (
          <>
            <h2 className="draw-title">全员 {n} 人盲抽完成！</h2>
            <p className="muted">请将平板交回说书人，点击下方按钮即可按实抽结果锁定魔典并开始第一夜。</p>
            <div className="show-actions">
              <button className="primary big" disabled={applying} onClick={confirmAndApply}>
                {applying ? '正在同步魔典座位…' : canReorder ? '锁定盲抽座位，返回魔典' : '返回魔典'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
