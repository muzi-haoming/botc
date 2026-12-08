import { useState } from 'react'
import { clockIndex, useTicker } from './live.js'
import { cn, seatName } from './util.js'
import Icon from './Icon.jsx'
import Companion, { ST_LINES } from './Companion.jsx'

const SPEEDS = [[0.6, '快'], [1, '中'], [1.6, '慢']]

export default function DayPanel({ meta, s, sel, setSel, mode, setMode, send, call, busy, skew }) {
  const [spyTf, setSpyTf] = useState(false)
  const [recDemon, setRecDemon] = useState(false)
  const [manual, setManual] = useState(false)
  const [speed, setSpeed] = useState(1)
  const need = Math.ceil(s.alive.length / 2)
  const votes = Object.entries(s.votes || {}).map(([x, v]) => [+x, v]).sort((a, b) => b[1] - a[1])
  const top = votes[0]?.[1] || 0
  const leaders = votes.filter(([, v]) => v === top)
  const willExecute = !s.day_closed && top >= need && leaders.length === 1 ? leaders[0][0] : null
  const name = (x) => seatName(s.names, x)
  const v = s.vote
  const running = v?.started_at != null
  useTicker(running)

  if (s.current != null) {
    const canVote = (x) => s.alive.includes(x) || s.ghost.includes(x)
    const hands = (v?.hands || []).filter(canVote)
    const idx = clockIndex(v, skew.current)
    return (
      <div className="step">
        <div className="card">
          <div className="st-buddy">
            <Companion role="storyteller" mood="awake" size={66} lines={ST_LINES} say="数票慢一点，留点悬念。" />
            <div><div className="eyebrow">第 {s.day} 天 · 投票</div><h2>对 {name(s.current)} 投票</h2></div>
          </div>
          <p className="muted">处决至少需要 {need} 票，并且要比今天其他人票多。死者举手会用掉死者票。</p>
          {!manual && v && <>
            <p className="big-count">{hands.length} 人举手{hands.length >= need ? ' · 够处决线' : ''}</p>
            <p className="small muted">举手：{hands.length ? hands.map(name).join('、') : '还没有人'}</p>
            {!running ? <>
              <p className="small">玩家在手机上举手。准备好后开始时钟：指针从 {name(v.order[0])} 开始顺时针走一圈，走过谁，谁的手就锁定。</p>
              <div className="row">
                <span className="small muted">速度</span>
                {SPEEDS.map(([t, l]) => <button key={t} className={'chip' + (speed === t ? ' on' : '')} onClick={() => setSpeed(t)}>{l}</button>)}
              </div>
              <button className="primary" disabled={busy} onClick={() => call('/api/st/vote/start', { interval: speed })}><Icon name="clock" />开始时钟投票</button>
              <button className="ghost" onClick={() => { setManual(true); setSel(hands) }}>改为手动计票</button>
            </> : <>
              <p className="clock-progress"><Icon name="clock" />指针在 {idx < v.order.length ? name(v.order[Math.max(0, idx)]) : '终点'}（{Math.min(idx + 1, v.order.length)}/{v.order.length}）</p>
              <button className="ghost" disabled={busy} onClick={() => call('/api/st/vote/cancel', {})}>取消重来</button>
            </>}
          </>}
          {(manual || !v) && <>
            <p className="muted small">在圆盘上点选举手的玩家。</p>
            <p className="big-count">{sel.length} 票{sel.length >= need ? ' · 够处决线' : ''}</p>
            <div className="row">
              <button className="ghost" onClick={() => setSel([...s.alive, ...s.ghost])}>全选可投票者</button>
              <button className="ghost" onClick={() => setSel([])}>清空</button>
              {v && <button className="ghost" onClick={() => { setManual(false); setSel([]) }}>回到时钟投票</button>}
            </div>
            <button className="primary" disabled={busy} onClick={() => send({ t: 'vote', target: s.current, voters: sel })}>确认投票</button>
          </>}
        </div>
      </div>
    )
  }

  const [a, b] = sel
  const needSpy = mode === 'nominate' && b && s.roles[b] === 'virgin' && !s.virgin_used && s.roles[a] === 'spy'
  const needRec = mode === 'slayer' && b && s.roles[a] === 'slayer' && !s.slayer_used && s.roles[b] === 'recluse'
  const reqs = s.requests || []
  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role="storyteller" mood="idle" size={66} lines={ST_LINES}
            say={s.day_closed ? '今天的审判结束了，准备入夜吧。' : reqs.length ? '有玩家在等你处理申请。' : '天亮了，让大家聊一聊。'} />
          <div><div className="eyebrow">第 {s.day} 天</div><h2>{s.day_closed ? `今天已处决 ${name(s.executed)}` : '提名与投票'}</h2></div>
        </div>
        <p className="muted">存活 {s.alive.length} 人 · 处决至少 {need} 票 · 每人每天提名一次、被提名一次</p>

        {reqs.length > 0 && !mode && (
          <div className="card inner requests">
            <h4>玩家申请（{reqs.length}）</h4>
            {reqs.map((r) => (
              <div key={r.id} className="row between">
                <span>{name(r.seat)} {r.type === 'nominate' ? '提名' : '向'} <b>{name(r.target)}</b>{r.type === 'nominate' ? '' : ' 开枪'}</span>
                <span className="row">
                  <button className="primary small" onClick={() => { setMode(r.type); setSel([r.seat, r.target]) }}>处理</button>
                  <button className="ghost small" onClick={() => call('/api/st/reject', { id: r.id })}>拒绝</button>
                </span>
              </div>
            ))}
          </div>
        )}

        {votes.length > 0 && (
          <ul className="votes">
            {votes.map(([x, n]) => <li key={x} className={x === willExecute ? 'lead' : ''}>{name(x)}：{n} 票{x === willExecute ? ' · 将被处决' : ''}</li>)}
          </ul>
        )}

        {!mode && <div className="row wrap">
          <button disabled={s.day_closed} onClick={() => { setMode('nominate'); setSel([]) }}>提名</button>
          <button onClick={() => { setMode('slayer'); setSel([]) }}>公开开枪（猎手）</button>
        </div>}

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
            {mode === 'nominate' && b && s.roles[b] === 'virgin' && !s.virgin_used && <p className="hint">{name(b)} 是贞洁者，第一次被提名</p>}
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
