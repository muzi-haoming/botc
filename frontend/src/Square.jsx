import { clockIndex, useTicker } from './live.js'
import Icon from './Icon.jsx'

// 座位在圆上的位置（1 号在正上方，顺时针）
export function seatPos(i, n) {
  const R = n > 10 ? 41 : 39
  const a = (i / n) * 2 * Math.PI - Math.PI / 2
  return { left: `${50 + R * Math.cos(a)}%`, top: `${50 + R * Math.sin(a)}%`, angle: a }
}

// 时钟投票的指针：从圆心指向当前被数到的座位
export function Needle({ vote, n, skew }) {
  useTicker(vote?.started_at != null)
  if (!vote || vote.started_at == null) return null
  const idx = Math.min(Math.max(clockIndex(vote, skew), 0), vote.order.length - 1)
  const deg = ((vote.order[0] - 1 + idx) / n) * 360 // 一直递增：从 8 号走到 1 号时不会倒转一圈
  return <div className="needle" style={{ transform: `translate(-50%, -100%) rotate(${deg}deg)` }} aria-hidden />
}

// 玩家页的公开小镇广场：所有人都能看到的信息（座位、存活、死者票、举手、投票指针）
export default function Square({ d, me, sel = [], onClick, center, skew, pickable }) {
  const n = d.n
  const vote = d.vote
  const idx = clockIndex(vote, skew)
  return (
    <section className="ring square" aria-label="小镇广场">
      <div className="center">{center}</div>
      <Needle vote={vote} n={n} skew={skew} />
      {d.seats.map((x, i) => {
        const pos = seatPos(i, n)
        const hand = vote?.hands?.includes(x.seat)
        const locked = vote && idx > vote.order.indexOf(x.seat)
        const nominee = d.current === x.seat
        const cls = ['seat', 'pub', !x.alive && 'dead', x.seat === me && 'me', sel.includes(x.seat) && 'selected',
          nominee && 'nominee', pickable && !pickable(x.seat) && 'nopick', n > 11 && 'small'].filter(Boolean).join(' ')
        return (
          <button key={x.seat} className={cls} style={{ left: pos.left, top: pos.top }} onClick={() => onClick?.(x.seat)}
            aria-label={`${x.seat}号 ${x.name}${x.alive ? '' : ' 已死亡'}${hand ? ' 举手' : ''}`} aria-pressed={sel.includes(x.seat)}>
            <span className="num">{x.seat}</span>
            <span className="name big-name">{x.name !== `${x.seat}号` ? x.name : `${x.seat}号`}</span>
            {x.seat === me && <span className="me-tag">我</span>}
            {!x.alive && <span className="tag-dead">{x.ghost_vote ? '有票' : '无票'}</span>}
            {hand && <span className={'hand' + (locked ? ' locked' : '')}><Icon name="hand" size={15} /></span>}
          </button>
        )
      })}
    </section>
  )
}
