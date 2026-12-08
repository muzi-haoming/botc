import { useState } from 'react'
import { cn, seatName } from './util.js'
import Icon from './Icon.jsx'
import Companion, { ST_LINES } from './Companion.jsx'

export default function DayPanel({ meta, s, sel, setSel, mode, setMode, send, busy }) {
  const [spyTf, setSpyTf] = useState(false)
  const [recDemon, setRecDemon] = useState(false)
  const need = Math.ceil(s.alive.length / 2)
  const votes = Object.entries(s.votes || {}).map(([x, v]) => [+x, v]).sort((a, b) => b[1] - a[1])
  const top = votes[0]?.[1] || 0
  const leaders = votes.filter(([, v]) => v === top)
  const willExecute = !s.day_closed && top >= need && leaders.length === 1 ? leaders[0][0] : null
  const name = (x) => seatName(s.names, x)

  if (s.current != null) {
    return (
      <div className="step">
        <div className="card">
          <div className="st-buddy">
            <Companion role="storyteller" mood="awake" size={66} lines={ST_LINES} say="在圆盘上点选举手的玩家。" />
            <div><div className="eyebrow">第 {s.day} 天 · 计票</div><h2>对 {name(s.current)} 投票</h2></div>
          </div>
          <p className="muted">处决至少需要 {need} 票，且高于今天其他被提名者。死者举手会消耗死者票。</p>
          <p className="big-count">{sel.length} 票{sel.length >= need ? ' · 够处决线' : ''}</p>
          <div className="row wrap">
            <button className="ghost" onClick={() => setSel([...s.alive, ...s.ghost])}>全选可投票者</button>
            <button className="ghost" onClick={() => setSel([])}>清空</button>
          </div>
          <button className="primary" disabled={busy} onClick={() => send({ t: 'vote', target: s.current, voters: sel })}>确认投票结果</button>
        </div>
      </div>
    )
  }

  const [a, b] = sel
  const needSpy = mode === 'nominate' && b && s.alive.includes(b) && s.roles[b] === 'virgin' && !s.virgin_used && s.roles[a] === 'spy'
  const needRec = mode === 'slayer' && b && s.roles[a] === 'slayer' && !s.slayer_used && s.roles[b] === 'recluse'

  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role="storyteller" mood="idle" size={66} lines={ST_LINES}
            say={s.day_closed ? '今天的审判结束了，准备入夜吧。' : '天亮了，让大家自由讨论。'} />
          <div><div className="eyebrow">第 {s.day} 天</div><h2>{s.day_closed ? `今天已处决 ${name(s.executed)}` : '提名与投票'}</h2></div>
        </div>
        <p className="muted">存活 {s.alive.length} 人 · 处决至少 {need} 票 · 每人每天提名一次、被提名一次</p>

        {votes.length > 0 && (
          <ul className="votes">
            {votes.map(([x, n]) => <li key={x} className={x === willExecute ? 'lead' : ''}>{name(x)}：{n} 票{x === willExecute ? ' · 将被处决' : ''}</li>)}
          </ul>
        )}

        {!mode && (
          <div className="row wrap">
            <button disabled={s.day_closed} onClick={() => { setMode('nominate'); setSel([]) }}>提名</button>
            <button onClick={() => { setMode('slayer'); setSel([]) }}>公开开枪（猎手）</button>
          </div>
        )}

        {mode && (
          <div className="card inner">
            <p>{mode === 'nominate' ? '先点提名者，再点被提名者：' : '先点开枪者，再点目标：'}
              <b>{a ? name(a) : '？'} → {b ? name(b) : '？'}</b></p>
            {needSpy && <label className="chk"><input type="checkbox" checked={spyTf} onChange={(e) => setSpyTf(e.target.checked)} />间谍此时登记为镇民（贞洁者会处决他）</label>}
            {needRec && <label className="chk"><input type="checkbox" checked={recDemon} onChange={(e) => setRecDemon(e.target.checked)} />隐士此时登记为恶魔（会被打死）</label>}
            <div className="row">
              <button className="primary" disabled={busy || sel.length !== 2}
                onClick={() => send(mode === 'nominate'
                  ? { t: 'nominate', by: a, target: b, spy_as_townsfolk: spyTf }
                  : { t: 'slayer', by: a, target: b, recluse_as_demon: recDemon })}>确认</button>
              <button className="ghost" onClick={() => { setMode(null); setSel([]) }}>取消</button>
            </div>
            {mode === 'nominate' && b && s.alive.includes(b) && s.roles[b] === 'virgin' && !s.virgin_used && <p className="hint">{name(b)} 是存活贞洁者，第一次被提名</p>}
            {mode === 'slayer' && a && s.roles[a] !== 'slayer' && <p className="hint">{name(a)} 不是真猎手（{cn(meta, s.roles[a])}），开枪不会有效果</p>}
          </div>
        )}

        <hr />
        <p>{s.day_closed ? '准备入夜。' : willExecute ? `结束白天将处决 ${name(willExecute)}（${cn(meta, s.roles[willExecute])}）` : '目前没有人达到处决条件，结束白天将无人处决。'}</p>
        <button className="primary" disabled={busy} onClick={() => send({ t: 'end_day' })}><Icon name="moon" />结束白天，入夜</button>
      </div>
    </div>
  )
}
